(() => {
  'use strict';

  const API = 'https://api.mangadex.org';
  const TOKEN_URL = 'https://auth.mangadex.org/realms/mangadex/protocol/openid-connect/token';
  const STATUS_TTL = 10 * 60e3;
  const MAX_JUMP = 10;

  const FLAGS = { jp: 'ja', kr: 'ko', cn: 'zh', hk: 'zh', gb: 'en', us: 'en' };
  const optionByLabel = (facet) => Object.fromEntries(mdfFacets[facet].options.map(([value, label]) => [label.toLowerCase(), value]));
  const RATING = optionByLabel('rating');
  const PUB = optionByLabel('pub');
  const TAG_ID = Object.fromEntries(Object.values(mdfTags).flat().map(([id, name]) => [name.toLowerCase(), id]));

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  // ---------------------------------------------------------------- Keadaan

  // pick[facet][nilai] = 1 (wajib) atau -1 (dikecualikan)
  const filter = { on: true, text: '', tagMode: 'and', dim: false, badge: true, pick: {} };
  let auth = {};
  const status = { map: null, at: 0, who: '', loading: null, error: '', retryAt: 0 };
  const known = new Map(); // id manga -> data dari respons API milik situs
  let stats = { total: 0, shown: 0, unknown: 0, counts: {} };
  let jump = { active: false, message: '' };
  let login = { busy: false, note: '', ok: false };
  // Panel melayang. detached hanya berarti di ekstensi: true kalau panel dilepas dari ikonnya.
  const place = { detached: false, open: false };

  const picks = (facet) => Object.entries(filter.pick[facet] || {});
  const facetActive = (facet) => picks(facet).length > 0;
  const anyFilter = () => !!filter.text.trim() || ['tag', ...Object.keys(mdfFacets)].some(facetActive);
  let revision = 0; // naik setiap kali pengguna mengubah filter atau panel di tab ini
  const saveFilter = () => {
    revision++;
    return mdfPlatform.save({ filter });
  };

  // ------------------------------------------------------- Membaca kartu judul

  const SLIDE = '.swiper-slide, .mdf-slide-off';
  const TITLE_LINK = 'a[href^="/title/"]';
  // Yang terakhir adalah sampul di tab Recommendations.
  const CARD = `.manga-card, .chapter-feed__container, .hchaptercard, ${SLIDE}, ul.grid > li:has(> ${TITLE_LINK})`;
  const idFrom = (href, kind) => href?.match(new RegExp(`/${kind}/([0-9a-f-]{36})`))?.[1];

  function findCards() {
    const cards = [];
    for (const el of document.querySelectorAll(CARD)) {
      if (el.matches(SLIDE) && el.querySelector('.manga-card')) continue;
      const id = idFrom(el.querySelector(TITLE_LINK)?.getAttribute('href'), 'title');
      if (id) cards.push({ el, id });
      else if (el.dataset.mdfHide || el.dataset.mdfStatus) mark(el, '', '');
    }
    return cards;
  }

  // .manga-card menampilkan semua datanya, jadi tetap terbaca walau respons API tidak tertangkap.
  function readDom(el) {
    const info = {};
    if (!el.matches('.manga-card')) return info;
    const row = el.querySelector('.tags-row');
    if (row) {
      info.tags = [...row.querySelectorAll('a[href^="/tag/"]')].map((a) => idFrom(a.getAttribute('href'), 'tag'));
      // Rating dan beberapa tag (mis. Doujinshi) ditampilkan sebagai label biasa, bukan link.
      let safe = true;
      for (const span of row.querySelectorAll(':scope > span')) {
        const label = span.textContent.trim().toLowerCase();
        if (TAG_ID[label]) info.tags.push(TAG_ID[label]);
        else {
          safe = false;
          if (RATING[label]) info.rating = RATING[label];
        }
      }
      // Rating "safe" tidak diberi label sama sekali.
      if (safe) info.rating = 'safe';
    }
    info.pub = PUB[el.querySelector('.status')?.textContent.trim().toLowerCase()];
    const flag = el.querySelector('.title img')?.getAttribute('src')?.match(/\/flags\/([a-z]+)/)?.[1];
    if (flag) info.lang = FLAGS[flag] || 'other';
    return info;
  }

  function normalizeLang(lang) {
    if (!lang) return undefined;
    const base = lang.split('-')[0];
    return mdfFacets.lang.options.some(([v]) => v === base) ? base : 'other';
  }

  function describe({ el, id }) {
    const api = known.get(id) || {};
    const dom = readDom(el);
    return {
      tags: api.tags || dom.tags,
      rating: api.rating || dom.rating,
      pub: api.pub || dom.pub,
      demo: api.demo,
      lang: normalizeLang(api.lang) || dom.lang,
      status: status.map ? status.map[id] || 'none' : undefined,
      names: `${el.textContent}\n${api.names || ''}`.toLowerCase(),
    };
  }

  // -------------------------------------------------------------- Mencocokkan

  // Data yang tidak diketahui tidak pernah membuat judul disembunyikan, hanya dihitung.
  function judge(info) {
    let unknown = false;
    let pass = true;

    const text = filter.text.trim().toLowerCase();
    if (text && !info.names.includes(text)) pass = false;

    for (const facet of Object.keys(mdfFacets)) {
      const chosen = picks(facet);
      if (!chosen.length) continue;
      const value = info[facet];
      if (value === undefined) {
        unknown = true;
        continue;
      }
      const verdict = filter.pick[facet][value];
      if (verdict === -1 || (verdict !== 1 && chosen.some(([, v]) => v === 1))) pass = false;
    }

    const tags = picks('tag');
    if (tags.length) {
      if (!info.tags) unknown = true;
      else {
        const has = (id) => info.tags.includes(id);
        const include = tags.filter(([, v]) => v === 1).map(([id]) => id);
        const exclude = tags.filter(([, v]) => v === -1).map(([id]) => id);
        if (exclude.some(has)) pass = false;
        if (include.length && !(filter.tagMode === 'and' ? include.every(has) : include.some(has))) pass = false;
      }
    }
    return { pass, unknown: unknown && pass };
  }

  function mark(el, hide, statusName) {
    let changed = false;
    for (const [key, value] of [['mdfHide', hide], ['mdfStatus', statusName]]) {
      if ((el.dataset[key] || '') === value) continue;
      if (value) el.dataset[key] = value;
      else delete el.dataset[key];
      changed ||= key === 'mdfHide';
    }
    return changed;
  }

  let lastUrl = '';
  function apply() {
    if (lastUrl !== location.href && !jump.active) jump.message = '';
    lastUrl = location.href;
    const active = filter.on && anyFilter();
    const next = { total: 0, shown: 0, unknown: 0, counts: {} };
    const count = (facet, value) => {
      const bucket = (next.counts[facet] ||= {});
      bucket[value] = (bucket[value] || 0) + 1;
    };
    let syncSlides = false;

    for (const card of findCards()) {
      const info = describe(card);
      const { pass, unknown } = active ? judge(info) : { pass: true, unknown: false };
      next.total++;
      if (pass) next.shown++;
      if (unknown) next.unknown++;
      for (const facet of Object.keys(mdfFacets)) if (info[facet] !== undefined) count(facet, info[facet]);
      for (const tag of info.tags || []) count('tag', tag);

      const badge = filter.badge && info.status && info.status !== 'none' ? info.status : '';
      const changed = mark(card.el, pass ? '' : filter.dim ? 'dim' : 'hide', badge);
      if ((changed || !pass) && card.el.matches(SLIDE)) syncSlides = true;
    }

    stats = next;
    if (syncSlides) document.dispatchEvent(new CustomEvent('mdfilter:swipers'));
    render();
  }

  let applyTimer = 0;
  function scheduleApply() {
    if (!applyTimer) {
      applyTimer = setTimeout(() => {
        applyTimer = 0;
        apply();
      }, 60);
    }
  }

  // ------------------------------------------------- Status baca (butuh akun)

  class AuthError extends Error {}

  // Sesi login milik situs sendiri. Token hanya dikirim ke api.mangadex.org.
  function siteSession() {
    try {
      const key = Object.keys(localStorage).find((k) => k.startsWith('oidc.user:https://auth.mangadex.org'));
      const user = key && JSON.parse(localStorage.getItem(key));
      if (!user?.access_token) return null;
      return {
        who: 'site:' + (user.profile?.sub || ''),
        token: user.access_token,
        valid: user.expires_at * 1000 > Date.now() + 5000,
      };
    } catch {
      return null;
    }
  }

  async function requestToken(params) {
    const res = await mdfPlatform.request(TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: auth.client_id, client_secret: auth.client_secret, ...params }).toString(),
    });
    if (res.status === 200 && res.json?.access_token) {
      auth.access = res.json.access_token;
      auth.exp = Date.now() + (res.json.expires_in || 900) * 1000;
      auth.refresh = res.json.refresh_token || auth.refresh;
      await mdfPlatform.save({ auth });
      return auth.access;
    }
    if (res.status >= 500 || res.status === 429) throw new Error('Server login MangaDex sedang bermasalah.');
    return null;
  }

  async function clientToken(renew) {
    if (!auth.client_id) return null;
    if (!renew && auth.access && auth.exp > Date.now() + 10e3) return auth.access;
    const token =
      (auth.refresh && (await requestToken({ grant_type: 'refresh_token', refresh_token: auth.refresh }))) ||
      (auth.password &&
        (await requestToken({ grant_type: 'password', username: auth.username, password: auth.password })));
    if (!token) throw new AuthError('Login API client ditolak atau sudah habis. Masuk lagi di bagian Akun.');
    return token;
  }

  async function fetchStatuses() {
    let session = siteSession();
    // Token kedaluwarsa diperbarui sendiri oleh situs saat halaman dimuat. Tunggu sebentar.
    for (let i = 0; session && !session.valid && i < 16; i++) {
      await sleep(500);
      session = siteSession();
    }
    const get = (token) =>
      mdfPlatform.request(API + '/manga/status', { headers: { Authorization: 'Bearer ' + token } });

    let res = null;
    let who = '';
    if (session?.valid) {
      who = session.who;
      res = await get(session.token);
    }
    if ((!res || res.status === 401) && auth.client_id) {
      who = 'client:' + auth.username;
      res = await get(await clientToken(false));
      if (res.status === 401) res = await get(await clientToken(true));
    }
    if (!res) throw new AuthError('Belum masuk. Login di MangaDex, atau isi API client di bagian Akun.');
    if (res.status === 401) throw new AuthError('MangaDex menolak sesi ini. Coba login ulang.');
    if (res.status === 429) throw new Error('Terlalu banyak permintaan ke MangaDex. Coba lagi sebentar.');
    if (res.status !== 200) throw new Error(`MangaDex membalas dengan kode ${res.status}.`);
    setStatuses(res.json?.statuses, who);
  }

  function setStatuses(map, who) {
    // API mengirim array kosong, bukan objek, kalau belum ada judul yang disimpan.
    status.map = map && !Array.isArray(map) ? map : {};
    status.at = Date.now();
    status.who = who;
    status.error = '';
    saveStatuses();
  }

  const saveStatuses = () => mdfPlatform.save({ statuses: { map: status.map, at: status.at, who: status.who } });

  function loadStatuses(force = false) {
    if (status.loading) return status.loading;
    if (!force && ((status.map && Date.now() - status.at < STATUS_TTL) || Date.now() < status.retryAt)) return;
    status.loading = fetchStatuses()
      .catch((error) => {
        status.error = error instanceof TypeError ? 'Tidak bisa menghubungi MangaDex.' : error.message;
        status.retryAt = Date.now() + 60e3;
        // Jangan menyaring dengan data akun yang sudah keluar.
        if (error instanceof AuthError) status.map = null;
      })
      .finally(() => {
        status.loading = null;
        apply();
      });
    render();
    return status.loading;
  }

  // Status hanya diambil kalau memang dipakai dan ada akunnya.
  function refreshIfNeeded() {
    if (!filter.on) return;
    if (facetActive('status') || (filter.badge && (siteSession() || auth.client_id))) loadStatuses();
  }

  // --------------------------------------------- Mencari halaman yang cocok

  // Sebagian halaman memakai link, Library memakai tombol tanpa URL. Yang sama hanyalah susunannya.
  function pagination() {
    const current = [...document.querySelectorAll('.md-content .flex-wrap.justify-center > .md-btn.primary')]
      .find((el) => /^\d+$/.test(el.textContent.trim()));
    if (!current) return { page: 1, next: null };
    const page = Number(current.textContent);
    return { page, next: [...current.parentElement.children].find((el) => el.textContent.trim() === String(page + 1)) };
  }

  async function jumpToMatch() {
    jump = { active: true, message: '' };
    const signature = () => findCards().map((c) => c.id).join();
    let message = `Belum ada yang cocok setelah ${MAX_JUMP} halaman.`;
    for (let i = 0; i < MAX_JUMP && jump.active; i++) {
      const { next } = pagination();
      if (!next) {
        message = 'Sudah di halaman terakhir, tidak ada yang cocok.';
        break;
      }
      const before = signature();
      next.click();
      render();
      let loaded = false;
      for (let t = 0; t < 40 && jump.active && !loaded; t++) {
        await sleep(300);
        const now = signature();
        loaded = !!now && now !== before;
      }
      if (!jump.active) break;
      if (!loaded) {
        message = 'Halaman berikutnya tidak termuat.';
        break;
      }
      await sleep(1000); // beri waktu datanya lengkap, sekaligus menjaga batas permintaan MangaDex
      apply();
      if (stats.shown) {
        message = '';
        break;
      }
    }
    jump = { active: false, message: jump.active ? message : '' };
    render();
  }

  // ------------------------------------------------------------------ Tampilan

  const PAGE_CSS = `
    [data-mdf-hide="hide"] { display: none !important; }
    [data-mdf-hide="dim"] { opacity: .22 !important; filter: grayscale(1); transition: opacity .15s; }
    [data-mdf-hide="dim"]:hover { opacity: 1 !important; filter: none; }
    .manga-card[data-mdf-status] .manga-card-cover,
    .chapter-feed__container[data-mdf-status] .chapter-feed__cover { position: relative; }
    .manga-card[data-mdf-status] .manga-card-cover::after,
    .chapter-feed__container[data-mdf-status] .chapter-feed__cover::after {
      position: absolute; top: 4px; left: 4px; z-index: 1; padding: 1px 6px; border-radius: 3px;
      background: rgb(20 21 23 / .88); color: #fff; font-size: 11px; font-weight: 600; line-height: 1.5; pointer-events: none;
    }
    ${mdfFacets.status.options
      .map(([v, label]) => `[data-mdf-status="${v}"] :is(.manga-card-cover, .chapter-feed__cover)::after { content: "${label}"; }`)
      .join('\n')}
  `;

  function theme() {
    const css = getComputedStyle(document.documentElement);
    const vars = {};
    for (const name of ['background', 'accent', 'accent-10', 'accent-20', 'primary', 'danger']) {
      vars['--md-' + name] = css.getPropertyValue('--md-' + name).trim();
    }
    const [r, g, b] = vars['--md-background'].split(/[\s,]+/).map(Number);
    return { vars, light: r * 0.299 + g * 0.587 + b * 0.114 > 140 };
  }

  // Semua yang perlu digambar panel. Harus bisa dikirim sebagai pesan ke popup, jadi tanpa token dan password.
  function view() {
    const active = anyFilter();
    const { page, next } = pagination();
    return {
      filter, stats, jump, login, page, active,
      filtering: active && filter.on,
      canJump: !!next,
      status: { loading: !!status.loading, error: status.error, at: status.at, count: status.map && Object.keys(status.map).length },
      account: {
        site: !!siteSession()?.valid,
        client: auth.client_id ? { id: auth.client_id, name: auth.username, keep: !!auth.password } : null,
      },
      oldScript: !!document.querySelector('#custom-filter-container'),
      theme: theme(),
    };
  }

  let floatingWindow = null;
  const ports = new Set(); // popup ekstensi yang sedang terbuka
  let lastBadge = '';

  function render() {
    if (!floatingWindow) return;
    const current = view();
    floatingWindow.render(current, !mdfPlatform.popup || place.detached);
    for (const port of ports) port.postMessage(current);

    const badge = current.filtering ? String(current.stats.shown) : '';
    if (mdfPlatform.popup && lastBadge !== badge + location.href) {
      lastBadge = badge + location.href;
      mdfPlatform.popup.badge(badge);
    }
  }

  function changed() {
    jump.message = '';
    saveFilter();
    refreshIfNeeded();
    apply();
  }

  async function logIn({ client_id, client_secret, username, password, keep }) {
    const previous = auth;
    login = { busy: true, note: 'Memeriksa login...', ok: false };
    render();
    try {
      auth = { client_id, client_secret: client_secret || previous.client_secret, username };
      if (keep) auth.password = password;
      if (!(await requestToken({ grant_type: 'password', username, password }))) {
        throw new Error('Login ditolak. Periksa lagi keempat isiannya.');
      }
      login = { busy: false, note: 'Berhasil masuk.', ok: true };
      loadStatuses(true);
    } catch (error) {
      auth = previous;
      login = { busy: false, note: error instanceof TypeError ? 'Tidak bisa menghubungi MangaDex.' : error.message, ok: false };
    }
    render();
  }

  const SETTABLE = ['on', 'text', 'tagMode', 'dim', 'badge'];
  const actions = {
    render,
    cycle({ facet, value }) {
      const group = (filter.pick[facet] ||= {});
      const next = { undefined: 1, 1: -1, '-1': undefined }[group[value]];
      if (next) group[value] = next;
      else delete group[value];
      changed();
    },
    set({ key, value }) {
      if (!SETTABLE.includes(key)) return;
      filter[key] = value;
      changed();
    },
    reset() {
      filter.pick = {};
      filter.text = '';
      changed();
    },
    reloadStatus: () => loadStatuses(true),
    jump() {
      if (jump.active) {
        jump.active = false;
        render();
      } else jumpToMatch();
    },
    login: logIn,
    detach() {
      Object.assign(place, { detached: true, open: true });
      savePlace();
      render();
    },
    async attach() {
      Object.assign(place, { detached: false, open: false });
      await savePlace();
      render();
      mdfPlatform.popup?.open();
    },
  };
  const act = (name, data) => Object.hasOwn(actions, name) && actions[name](data);
  const savePlace = () => {
    revision++;
    return mdfPlatform.save({ place });
  };

  // --------------------------------------------------------------------- Mulai

  document.addEventListener('mdfilter:manga', (event) => {
    for (const manga of JSON.parse(event.detail)) known.set(manga.id, manga);
    scheduleApply();
  });
  document.addEventListener('mdfilter:statuses', (event) => {
    setStatuses(JSON.parse(event.detail), siteSession()?.who || '');
    scheduleApply();
  });
  document.addEventListener('mdfilter:status', (event) => {
    const { id, status: value } = JSON.parse(event.detail);
    if (!status.map) return;
    if (value) status.map[id] = value;
    else delete status.map[id];
    saveStatuses();
    scheduleApply();
  });

  const domReady = new Promise((resolve) => {
    if (document.readyState !== 'loading') resolve();
    else document.addEventListener('DOMContentLoaded', resolve, { once: true });
  });

  async function start() {
    const saved = await mdfPlatform.load(['filter', 'auth', 'statuses', 'place']);
    Object.assign(filter, saved.filter);
    Object.assign(place, saved.place);
    auth = saved.auth || {};
    await domReady;

    // Ekstensi dan userscript bisa saja terpasang bersamaan: cukup satu yang bekerja.
    if (document.documentElement.dataset.mdf) return;
    document.documentElement.dataset.mdf = '1';

    // Status tersimpan hanya dipakai kalau akunnya masih sama.
    const who = siteSession()?.who || (auth.client_id ? 'client:' + auth.username : '');
    if (saved.statuses && !status.map && who && saved.statuses.who === who) {
      Object.assign(status, { map: saved.statuses.map, at: saved.statuses.at, who });
    }

    floatingWindow = mdfCreateWindow({ act, canAttach: !!mdfPlatform.popup, place, save: savePlace });
    document.head.append(mdfH('style', { id: 'md-filter-style' }, PAGE_CSS));
    document.body.append(floatingWindow.host);
    mdfPlatform.onToggle(floatingWindow.toggle);
    mdfPlatform.popup?.onConnect((port) => {
      ports.add(port);
      port.onDisconnect.addListener(() => ports.delete(port));
      port.onMessage.addListener(({ name, data }) => act(name, data));
      apply();
    });
    new MutationObserver(scheduleApply).observe(document.body, {
      childList: true, subtree: true, attributes: true, attributeFilter: ['href'],
    });
    // Filter dan posisi panel bisa saja diubah dari tab MangaDex lain.
    document.addEventListener('visibilitychange', async () => {
      if (document.visibilityState !== 'visible') return;
      const before = revision;
      const latest = await mdfPlatform.load(['filter', 'place']);
      // Kalau pengguna sudah mengklik sesuatu selagi menunggu, data yang baru dibaca ini sudah basi.
      if (revision === before) {
        Object.assign(filter, latest.filter);
        Object.assign(place, latest.place);
        apply();
      }
      refreshIfNeeded();
    });
    apply();
    refreshIfNeeded();
  }
  start();
})();
