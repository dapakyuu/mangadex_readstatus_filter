// ==UserScript==
// @name         MangaDex Read Status Filter for Advanced Search
// @namespace    http://tampermonkey.net/
// @version      2.1
// @description  Filter titles on every MangaDex page by read status, genre/tag, content rating, publication status, demographic and language
// @author       dapakyuu
// @homepageURL  https://github.com/dapakyuu/mangadex_readstatus_filter
// @match        https://mangadex.org/*
// @run-at       document-start
// @grant        unsafeWindow
// @grant        GM_xmlhttpRequest
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_deleteValue
// @grant        GM_registerMenuCommand
// @connect      api.mangadex.org
// @connect      auth.mangadex.org
// ==/UserScript==

// File ini dihasilkan oleh build.mjs. Ubah kodenya di folder extension/ dan userscript/, bukan di sini.

// Berjalan di dunia halaman (MAIN), sebelum script MangaDex.
// Membaca salinan respons API yang memang sudah diminta situs, lalu meneruskan datanya ke core.js.
// File ini tidak pernah membuat permintaan sendiri dan tidak menyentuh token.
(() => {
  const win = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
  if (win.__mdfHook) return;
  win.__mdfHook = true;

  const API = 'https://api.mangadex.org/';
  const CARRIES_MANGA = /^(manga|chapter|list|user)(\/|$)/;
  const ONE_STATUS = /^manga\/([0-9a-f-]{36})\/status$/;

  const emit = (name, data) =>
    document.dispatchEvent(new CustomEvent('mdfilter:' + name, { detail: JSON.stringify(data) }));

  function slim(manga) {
    const a = manga.attributes;
    return {
      id: manga.id,
      tags: Array.isArray(a.tags) ? a.tags.map((t) => t.id) : undefined,
      rating: a.contentRating,
      pub: a.status,
      lang: a.originalLanguage,
      demo: a.publicationDemographic === undefined ? undefined : a.publicationDemographic || 'none',
      names: [a.title, ...(Array.isArray(a.altTitles) ? a.altTitles : [])]
        .flatMap((o) => Object.values(o || {}))
        .join('\n'),
    };
  }

  function collect(json) {
    const found = [];
    for (const item of [].concat(json?.data || [])) {
      for (const entity of [item, ...(item?.relationships || [])]) {
        if (entity?.type === 'manga' && entity.attributes) found.push(slim(entity));
      }
    }
    return found;
  }

  function inspect(url, method, body, json) {
    if (!json || json.result === 'error') return;
    const [path, query = ''] = url.slice(API.length).split('?');

    if (path === 'manga/status') {
      if (method === 'GET' && !query) emit('statuses', json.statuses || {});
      return;
    }
    const one = path.match(ONE_STATUS);
    if (one) {
      let status = json.status;
      if (method === 'POST') {
        try {
          status = JSON.parse(body).status;
        } catch {
          return;
        }
      }
      if (status !== undefined) emit('status', { id: one[1], status });
      return;
    }
    const manga = collect(json);
    if (manga.length) emit('manga', manga);
  }

  const wanted = (url) => url.startsWith(API) && CARRIES_MANGA.test(url.slice(API.length).split('?')[0]);

  const origFetch = win.fetch;
  win.fetch = function (input, init) {
    const result = origFetch.apply(this, arguments);
    try {
      const url = input && typeof input === 'object' && 'url' in input ? input.url : String(input);
      if (wanted(url)) {
        const method = String(init?.method || input?.method || 'GET').toUpperCase();
        result
          .then((res) => (res.ok ? res.clone().json() : null))
          .then((json) => inspect(url, method, init?.body, json))
          .catch(() => {});
      }
    } catch {
      // Jangan pernah mengganggu permintaan milik situs.
    }
    return result;
  };

  const xhr = win.XMLHttpRequest.prototype;
  const { open, send } = xhr;
  const calls = new WeakMap();
  xhr.open = function (method, url) {
    calls.set(this, { method: String(method).toUpperCase(), url: String(url) });
    return open.apply(this, arguments);
  };
  xhr.send = function (body) {
    const call = calls.get(this);
    if (call && wanted(call.url)) {
      this.addEventListener('load', () => {
        try {
          if (this.status < 200 || this.status > 299) return;
          const json = this.responseType === 'json' ? this.response : JSON.parse(this.responseText);
          inspect(call.url, call.method, body, json);
        } catch {
          // Respons bukan JSON: abaikan.
        }
      });
    }
    return send.apply(this, arguments);
  };

  // Carousel tetap menghitung slide yang hanya disembunyikan lewat CSS, akibatnya mode loop macet.
  // Jadi slide yang tersaring dilepas dari hitungannya dengan menukar kelas "swiper-slide".
  function syncSwiper(swiper) {
    const slides = [...swiper.wrapperEl.children].filter((s) => s.matches('.swiper-slide, .mdf-slide-off'));
    const hidden = (s) => s.dataset.mdfHide === 'hide';
    if (!slides.some((s) => hidden(s) === s.classList.contains('swiper-slide'))) return;

    slides.forEach((s, i) => (s.dataset.mdfOrder ??= s.dataset.swiperSlideIndex ?? i));
    const { loop } = swiper.params;
    if (loop) swiper.loopDestroy();
    for (const s of slides) {
      s.classList.toggle('swiper-slide', !hidden(s));
      s.classList.toggle('mdf-slide-off', hidden(s));
    }
    swiper.wrapperEl.append(...slides.sort((a, b) => a.dataset.mdfOrder - b.dataset.mdfOrder));
    if (loop) swiper.loopCreate();
    swiper.update();
    if (loop) swiper.slideToLoop(0, 0);
  }

  document.addEventListener('mdfilter:swipers', () => {
    for (const el of document.querySelectorAll('.swiper')) {
      try {
        if (el.swiper?.wrapperEl) syncSwiper(el.swiper);
      } catch (error) {
        console.warn('MangaDex Title Filter: carousel tidak bisa disesuaikan', error);
      }
    }
  });
})();

// Penyimpanan dan jaringan versi userscript. Padanannya untuk ekstensi: extension/platform.js.
const mdfPlatform = {
  async load(keys) {
    return Object.fromEntries(keys.map((k) => [k, GM_getValue(k)]).filter(([, v]) => v !== undefined));
  },
  async save(data) {
    for (const [key, value] of Object.entries(data)) GM_setValue(key, value);
  },
  request(url, { method = 'GET', headers = {}, body } = {}) {
    return new Promise((resolve, reject) => {
      const fail = () => reject(new TypeError('Jaringan gagal'));
      GM_xmlhttpRequest({
        method,
        url,
        headers,
        data: body,
        anonymous: true,
        timeout: 20000,
        onload(res) {
          let json = null;
          try {
            json = JSON.parse(res.responseText);
          } catch {
            // Dibiarkan null: pemanggil memeriksa status.
          }
          resolve({ status: res.status, json });
        },
        onerror: fail,
        ontimeout: fail,
      });
    });
  },
  onToggle(callback) {
    GM_registerMenuCommand('Buka/tutup panel filter', callback);
  },
};

// Pindahkan setelan versi 1.0 ke format baru, supaya tidak perlu diisi ulang.
if (GM_getValue('client_id') !== undefined && GM_getValue('auth') === undefined) {
  const old = Object.fromEntries(['username', 'password', 'client_id', 'client_secret'].map((k) => [k, GM_getValue(k, '')]));
  if (old.client_id && old.client_secret) GM_setValue('auth', old);
  const last = GM_getValue('lastFilterStatus', '');
  if (last) GM_setValue('filter', { pick: { status: { [last === 'null' ? 'none' : last]: 1 } } });
  for (const key of ['username', 'password', 'client_id', 'client_secret', 'lastFilterStatus']) GM_deleteValue(key);
}

// Daftar tag resmi MangaDex (GET /manga/tag, 25 Desember 2026). Ditanam di sini supaya filter genre tidak butuh API.
const mdfTags = {
  genre: [
    ["391b0423-d847-456f-aff0-8b0cfc03066b", "Action"],
    ["87cc87cd-a395-47af-b27a-93258283bbc6", "Adventure"],
    ["5920b825-4181-4a17-beeb-9918b0ff7a30", "Boys' Love"],
    ["4d32cc48-9f00-4cca-9b5a-a839f0764984", "Comedy"],
    ["5ca48985-9a9d-4bd8-be29-80dc0303db72", "Crime"],
    ["b9af3a63-f058-46de-a9a0-e0c13906197a", "Drama"],
    ["cdc58593-87dd-415e-bbc0-2ec27bf404cc", "Fantasy"],
    ["a3c67850-4684-404e-9b7f-c69850ee5da6", "Girls' Love"],
    ["33771934-028e-4cb3-8744-691e866a923e", "Historical"],
    ["cdad7e68-1419-41dd-bdce-27753074a640", "Horror"],
    ["ace04997-f6bd-436e-b261-779182193d3d", "Isekai"],
    ["81c836c9-914a-4eca-981a-560dad663e73", "Magical Girls"],
    ["50880a9d-5440-4732-9afb-8f457127e836", "Mecha"],
    ["c8cbe35b-1b2b-4a3f-9c37-db84c4514856", "Medical"],
    ["ee968100-4191-4968-93d3-f82d72be7e46", "Mystery"],
    ["b1e97889-25b4-4258-b28b-cd7f4d28ea9b", "Philosophical"],
    ["3b60b75c-a2d7-4860-ab56-05f391bb889c", "Psychological"],
    ["423e2eae-a7a2-4a8b-ac03-a8351462d71d", "Romance"],
    ["256c8bd9-4904-4360-bf4f-508a76d67183", "Sci-Fi"],
    ["e5301a23-ebd9-49dd-a0cb-2add944c7fe9", "Slice of Life"],
    ["69964a64-2f90-4d33-beeb-f3ed2875eb4c", "Sports"],
    ["7064a261-a137-4d3a-8848-2d385de3a99c", "Superhero"],
    ["07251805-a27e-4d59-b488-f0bfbec15168", "Thriller"],
    ["f8f62932-27da-4fe4-8ee1-6779a8c5edba", "Tragedy"],
    ["acc803a4-c95a-4c22-86fc-eb6b582d82a2", "Wuxia"],
  ],
  theme: [
    ["e64f6742-c834-471d-8d72-dd51fc02b835", "Aliens"],
    ["3de8c75d-8ee3-48ff-98ee-e20a65c86451", "Animals"],
    ["ea2bc92d-1c26-4930-9b7c-d5c0dc1b6869", "Cooking"],
    ["9ab53f92-3eed-4e9b-903a-917c86035ee3", "Crossdressing"],
    ["da2d50ca-3018-4cc0-ac7a-6b7d472a29ea", "Delinquents"],
    ["39730448-9a5f-48a2-85b0-a70db87b1233", "Demons"],
    ["2bd2e8d0-f146-434a-9b51-fc9ff2c5fe6a", "Genderswap"],
    ["3bb26d85-09d5-4d2e-880c-c34b974339e9", "Ghosts"],
    ["fad12b5e-68ba-460e-b933-9ae8318f5b65", "Gyaru"],
    ["aafb99c1-7f60-43fa-b75f-fc9502ce29c7", "Harem"],
    ["5bd0e105-4481-44ca-b6e7-7544da56b1a3", "Incest"],
    ["2d1f5d56-a1e5-4d0d-a961-2193588b08ec", "Loli"],
    ["85daba54-a71c-4554-8a28-9901a8b0afad", "Mafia"],
    ["a1f53773-c69a-4ce5-8cab-fffcd90b1565", "Magic"],
    ["cb562697-929f-4d28-9d66-6d3995bf2592", "Mahjong"],
    ["799c202e-7daa-44eb-9cf7-8a3c0441531e", "Martial Arts"],
    ["ac72833b-c4e9-4878-b9db-6c8a4a99444a", "Military"],
    ["dd1f77c5-dea9-4e2b-97ae-224af09caf99", "Monster Girls"],
    ["36fd93ea-e8b8-445e-b836-358f02b3d33d", "Monsters"],
    ["f42fbf9e-188a-447b-9fdc-f19dc1e4d685", "Music"],
    ["489dd859-9b61-4c37-af75-5b18e88daafc", "Ninja"],
    ["92d6d951-ca5e-429c-ac78-451071cbf064", "Office Workers"],
    ["df33b754-73a3-4c54-80e6-1a74a8058539", "Police"],
    ["9467335a-1b83-4497-9231-765337a00b96", "Post-Apocalyptic"],
    ["0bc90acb-ccc1-44ca-a34a-b9f3a73259d0", "Reincarnation"],
    ["65761a2a-415e-47f3-bef2-a9dababba7a6", "Reverse Harem"],
    ["81183756-1453-4c81-aa9e-f6e1b63be016", "Samurai"],
    ["caaa44eb-cd40-4177-b930-79d3ef2afe87", "School Life"],
    ["ddefd648-5140-4e5f-ba18-4eca4071d19b", "Shota"],
    ["eabc5b4c-6aff-42f3-b657-3e90cbd00b75", "Supernatural"],
    ["5fff9cde-849c-4d78-aab0-0d52b2ee1d25", "Survival"],
    ["292e862b-2d17-4062-90a2-0356caa4ae27", "Time Travel"],
    ["31932a7e-5b8e-49a6-9f12-2afa39dc544c", "Traditional Games"],
    ["d7d1730f-6eb0-4ba6-9437-602cac38664c", "Vampires"],
    ["9438db5a-7e2a-4ac0-b39e-e0d95a34b8a8", "Video Games"],
    ["d14322ac-4d6f-4e9b-afd9-629d5f4d8a41", "Villainess"],
    ["8c86611e-fab7-4986-9dec-d1a2f44acdd5", "Virtual Reality"],
    ["631ef465-9aba-4afb-b0fc-ea10efe274a8", "Zombies"],
  ],
  format: [
    ["b11fda93-8f1d-4bef-b2ed-8803d3733170", "4-Koma"],
    ["f4122d1c-3b44-44d0-9936-ff7502c39ad3", "Adaptation"],
    ["51d83883-4103-437c-b4b1-731cb73d786c", "Anthology"],
    ["0a39b5a1-b235-4886-a747-1d05d216532d", "Award Winning"],
    ["b13b2a48-c720-44a9-9c77-39c9979373fb", "Doujinshi"],
    ["7b2ce280-79ef-4c09-9b58-12b7c23a9b78", "Fan Colored"],
    ["f5ba408b-0e7a-484d-8d49-4e9125ac96de", "Full Color"],
    ["3e2b8dae-350e-4ab8-a8ce-016e844b9f0d", "Long Strip"],
    ["320831a8-4026-470b-94f6-8353740e6f04", "Official Colored"],
    ["0234a31e-a729-4e28-9d6a-3f87c4966b9e", "Oneshot"],
    ["891cf039-b895-47f0-9229-bef4c96eccd4", "Self-Published"],
    ["e197df38-d0e7-43b5-9b09-2842d0c326dd", "Web Comic"],
  ],
  content: [
    ["b29d6a3d-1569-4e7a-8caf-7557bc92cd5d", "Gore"],
    ["97893a4c-12af-4dac-b6be-0dffb353568e", "Sexual Violence"],
  ],
};

const mdfTagGroups = { genre: 'Genre', theme: 'Tema', format: 'Format', content: 'Konten' };

// Pilihan filter selain tag. Label rating dan status mengikuti tulisan di MangaDex.
const mdfFacets = {
  status: {
    title: 'Status baca',
    options: [
      ['none', 'Not Added'], ['reading', 'Reading'], ['plan_to_read', 'Plan to Read'], ['on_hold', 'On Hold'],
      ['re_reading', 'Re-Reading'], ['completed', 'Completed'], ['dropped', 'Dropped'],
    ],
  },
  rating: {
    title: 'Rating konten',
    options: [['safe', 'Safe'], ['suggestive', 'Suggestive'], ['erotica', 'Erotica'], ['pornographic', 'Mature']],
  },
  pub: {
    title: 'Status terbit',
    options: [['ongoing', 'Ongoing'], ['completed', 'Completed'], ['hiatus', 'Hiatus'], ['cancelled', 'Cancelled']],
  },
  demo: {
    title: 'Demografi',
    options: [['shounen', 'Shounen'], ['shoujo', 'Shoujo'], ['seinen', 'Seinen'], ['josei', 'Josei'], ['none', 'Tidak ada']],
  },
  lang: {
    title: 'Bahasa asal',
    options: [['ja', 'Jepang'], ['ko', 'Korea'], ['zh', 'Tionghoa'], ['en', 'Inggris'], ['other', 'Lainnya']],
  },
};

// Isi panel filter. Dipakai panel melayang di halaman (window.js) dan popup ekstensi (popup.js).
// Panel tidak menyimpan filter sendiri: render(view) menggambar, act(nama, data) meminta perubahan ke core.js.

const mdfIcons = {
  funnel: 'M3 5h18M6.5 12h11M10 19h4',
  minimize: 'M5 12h14',
  detach: 'M13 4h7v7M20 4l-9 9M17 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1h5',
  attach: 'M20 4l-9 9M11 6v7h7M17 16v3a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1h2',
};

function mdfIcon(name) {
  const make = (tag, attrs) => {
    const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
    return el;
  };
  const svg = make('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' });
  svg.append(make('path', {
    d: mdfIcons[name], fill: 'none', stroke: 'currentColor', 'stroke-width': 2.1, 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
  }));
  return svg;
}

function mdfH(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else if (key in el) el[key] = value;
    else el.setAttribute(key, value);
  }
  el.append(...children);
  return el;
}

// Warna mengikuti tema MangaDex lewat variabel --md-*. Di popup, nilainya dikirim oleh core.js.
const mdfPanelCss = `
  :host, :root {
    --bg: rgb(var(--md-background, 25 26 28)); --surface: rgb(var(--md-accent, 44 44 44));
    --raised: rgb(var(--md-accent-10, 61 61 61)); --hover: rgb(var(--md-accent-20, 79 79 79));
    --primary: rgb(var(--md-primary, 255 103 64)); --danger: rgb(var(--md-danger, 255 64 64));
    --fg: #f2f2f2; --muted: #b4b4b8; --on-primary: #191a1c;
  }
  :host([data-light]), :root[data-light] { --fg: #1f2023; --muted: #55565c; }
  * { box-sizing: border-box; font: inherit; color: inherit; }
  [hidden] { display: none !important; }
  button { background: none; border: 0; padding: 0; cursor: pointer; }
  :focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; }

  .panel { display: flex; flex-direction: column; color: var(--fg); background: var(--bg); overflow: hidden; }
  header { flex: none; padding: 12px 12px 12px 16px; background: var(--surface); container-type: inline-size; }
  @container (max-width: 330px) { .tool.text { padding: 0; background: none; } .tool.text span { display: none; } }
  .bar { display: flex; align-items: center; gap: 10px; }
  h2 { flex: 1; min-width: 0; margin: 0; font-size: 16px; font-weight: 700; white-space: nowrap; }
  .summary { margin-top: 2px; color: var(--muted); font-size: 13px; }
  .tool { display: flex; align-items: center; justify-content: center; gap: 6px; min-width: 32px; height: 32px; border-radius: 4px; font-size: 13px; font-weight: 600; }
  .tool.text { padding: 0 10px; background: var(--raised); }
  .tool:hover { background: var(--hover); }
  .tool svg { width: 18px; height: 18px; flex: none; }
  .body { flex: 1; min-height: 0; padding: 16px; overflow-y: auto; overscroll-behavior: contain; scrollbar-width: thin; scrollbar-color: var(--hover) transparent; }

  section + section { margin-top: 20px; }
  h3 { margin: 0; font-size: 14px; font-weight: 600; }
  h4 { width: 100%; margin: 8px 0 0; color: var(--muted); font-size: 12px; font-weight: 500; }
  .head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 8px; }
  .chips { display: flex; flex-wrap: wrap; gap: 6px; }
  .chip { padding: 4px 10px; min-height: 30px; background: var(--surface); border-radius: 4px; font-size: 13px; }
  .chip:hover { background: var(--raised); }
  .chip small { margin-left: 5px; color: var(--muted); font-size: 12px; }
  .chip[data-pick="1"] { background: var(--primary); color: var(--on-primary); font-weight: 600; }
  .chip[data-pick="1"] small { color: inherit; }
  .chip[data-pick="-1"] { background: none; box-shadow: inset 0 0 0 1.5px var(--danger); text-decoration: line-through; }

  input:not([type=checkbox]) {
    width: 100%; height: 36px; padding: 0 10px; background: var(--surface); border: 1px solid var(--hover); border-radius: 4px;
  }
  input::placeholder { color: var(--muted); opacity: 1; }
  .tagsearch { margin-bottom: 4px; }
  .seg { display: flex; background: var(--surface); border-radius: 4px; font-size: 12px; }
  .seg button { padding: 4px 10px; min-height: 28px; border-radius: 4px; }
  .seg button[aria-pressed=true] { background: var(--hover); font-weight: 600; }
  .link { font-size: 13px; text-decoration: underline; text-underline-offset: 3px; white-space: nowrap; }
  .link:hover { color: var(--primary); }
  .more { margin-top: 10px; }
  .btn { min-height: 36px; padding: 0 14px; background: var(--raised); border-radius: 4px; font-weight: 600; }
  .btn:hover { background: var(--hover); }
  .btn.main { background: var(--primary); color: var(--on-primary); }
  .btn:disabled { opacity: .6; cursor: progress; }

  .hint { margin: 8px 0 0; color: var(--muted); font-size: 13px; }
  .hint.bad { color: var(--fg); padding: 8px 10px; background: var(--surface); border-radius: 4px; }
  details { margin-top: 16px; border-top: 1px solid var(--raised); padding-top: 14px; }
  summary { cursor: pointer; font-weight: 600; }
  details > :not(summary) { margin-top: 14px; }
  label.check { display: flex; align-items: center; gap: 10px; min-height: 32px; cursor: pointer; }
  input[type=checkbox] { width: 18px; height: 18px; margin: 0; accent-color: var(--primary); flex: none; }
  form { display: grid; gap: 10px; }
  form label:not(.check) { display: grid; gap: 4px; font-size: 13px; }
  @media (prefers-reduced-motion: no-preference) { .chip, .btn, .tool, .pill { transition: background-color .12s; } }
`;

// Teks dan tombol untuk halaman yang kosong karena filter. Dipakai panel dan pemberitahuan di halaman.
function mdfEmptyNotice(view) {
  const empty = view.filtering && view.stats.total > 0 && !view.stats.shown;
  return {
    visible: empty || view.jump.active,
    text: view.jump.active
      ? `Mencari judul yang cocok, sekarang halaman ${view.page}...`
      : view.jump.message || 'Tidak ada judul di halaman ini yang cocok dengan filter.',
    button: view.jump.active ? 'Berhenti' : 'Cari di halaman berikutnya',
    canJump: view.jump.active || view.canJump,
  };
}

// tools: tombol di kanan judul, [{ icon, label, text?, action }]. extraDisplay: elemen tambahan di bagian Tampilan.
function mdfCreatePanel({ act, tools, extraDisplay = [] }) {
  const h = mdfH;
  const chips = [];
  let view = null;
  let showAllTags = false;

  function chip(facet, value, label) {
    const number = h('small');
    const el = h('button', { type: 'button', className: 'chip', onclick: () => act('cycle', { facet, value }) }, label, number);
    chips.push({ el, number, facet, value, label });
    return el;
  }

  function facetSection(facet, ...extra) {
    const { title, options } = mdfFacets[facet];
    return h(
      'section', {},
      h('div', { className: 'head' }, h('h3', {}, title)),
      h('div', { className: 'chips' }, ...options.map(([value, label]) => chip(facet, value, label))),
      ...extra,
    );
  }

  const toggles = [];
  function toggle(label, key) {
    const box = h('input', { type: 'checkbox', onchange: () => act('set', { key, value: box.checked }) });
    toggles.push({ box, key });
    return h('label', { className: 'check' }, box, label);
  }

  const reset = h('button', { type: 'button', className: 'link', onclick: () => act('reset') }, 'Hapus semua');
  const summary = h('div', { className: 'summary', role: 'status' });
  const header = h(
    'header', {},
    h(
      'div', { className: 'bar' }, h('h2', {}, 'Filter judul'), reset,
      ...tools.map((t) =>
        h('button', { type: 'button', className: 'tool' + (t.text ? ' text' : ''), title: t.label, 'aria-label': t.label, 'data-action': t.action, onclick: () => act(t.action) },
          mdfIcon(t.icon), ...(t.text ? [h('span', {}, t.text)] : []))),
    ),
    summary,
  );

  const oldScript = h('p', { className: 'hint bad' }, 'Script versi 1.0 masih aktif di halaman ini. Matikan di Tampermonkey supaya tidak menyaring dua kali.');
  const text = h('input', {
    type: 'search', placeholder: 'Cari judul di halaman ini', 'aria-label': 'Cari judul di halaman ini',
    oninput: () => act('set', { key: 'text', value: text.value }),
  });
  const jumpText = h('p', { className: 'hint' });
  const jumpButton = h('button', { type: 'button', className: 'btn', onclick: () => act('jump') });
  const jumpBox = h('section', {}, jumpText, jumpButton);

  const statusNote = h('p', { className: 'hint', role: 'status' });
  const statusReload = h('button', { type: 'button', className: 'link', onclick: () => act('reloadStatus') }, 'Muat ulang status');

  const modes = [['and', 'Semua tag'], ['or', 'Salah satu']].map(([value, label]) => ({
    value, el: h('button', { type: 'button', onclick: () => act('set', { key: 'tagMode', value }) }, label),
  }));
  const tagSearch = h('input', {
    type: 'search', className: 'tagsearch', placeholder: 'Cari genre atau tag', 'aria-label': 'Cari genre atau tag', oninput: () => render(view),
  });
  const tagGroups = Object.entries(mdfTagGroups).map(([group, title]) => ({
    head: h('h4', {}, title),
    chips: mdfTags[group].map(([id, name]) => chip('tag', id, name)),
  }));
  const tagEmpty = h('p', { className: 'hint' });
  const tagMore = h('button', { type: 'button', className: 'link more', onclick: () => { showAllTags = !showAllTags; render(view); } });
  const unknown = h('p', { className: 'hint' });
  const others = h(
    'details', {}, h('summary', {}, 'Rating, status terbit, demografi, bahasa'),
    ...['rating', 'pub', 'demo', 'lang'].map((facet) => facetSection(facet)),
  );

  const account = h('p', { className: 'hint' });
  const login = accountForm();

  function accountForm() {
    const field = (name, label, type = 'text') =>
      h('label', {}, label, h('input', { name, type, required: true, autocomplete: 'off', spellcheck: false }));
    const keep = h('input', { type: 'checkbox', name: 'keep' });
    const note = h('p', { className: 'hint bad', role: 'status' });
    const button = h('button', { type: 'submit', className: 'btn main' }, 'Masuk');
    const form = h(
      'form', {
        onsubmit: (event) => {
          event.preventDefault();
          const values = Object.fromEntries(['client_id', 'client_secret', 'username', 'password'].map((n) => [n, form.elements[n].value.trim()]));
          act('login', { ...values, keep: keep.checked });
        },
      },
      field('client_id', 'Client ID'), field('client_secret', 'Client secret', 'password'),
      field('username', 'Username MangaDex'), field('password', 'Password', 'password'),
      h('label', { className: 'check' }, keep, 'Simpan password untuk masuk ulang otomatis'),
      note, button,
    );
    let filled = false;
    return {
      form,
      render({ login: state, account: { client } }) {
        note.hidden = !state.note;
        note.textContent = state.note;
        button.disabled = state.busy;
        const { elements } = form;
        // Client secret tidak pernah dikirim ke panel, cukup diberi tahu sudah tersimpan.
        elements.client_secret.required = !client;
        elements.client_secret.placeholder = client ? 'Tersimpan, isi kalau berubah' : '';
        if (state.ok) elements.password.value = elements.client_secret.value = '';
        if (client && !filled) {
          elements.client_id.value = client.id;
          elements.username.value = client.name;
          keep.checked = client.keep;
          filled = true;
        }
      },
    };
  }

  const el = h(
    'div', { className: 'panel' },
    header,
    h(
      'div', { className: 'body' },
      oldScript,
      h('section', {}, text, h('p', { className: 'hint' }, 'Klik pilihan sekali untuk mewajibkan, dua kali untuk mengecualikan.')),
      jumpBox,
      facetSection('status', statusNote, statusReload),
      h(
        'section', {},
        h('div', { className: 'head' }, h('h3', {}, 'Genre dan tag'),
          h('div', { className: 'seg', role: 'group', 'aria-label': 'Cara mencocokkan tag' }, ...modes.map((m) => m.el))),
        tagSearch,
        h('div', { className: 'chips' }, ...tagGroups.flatMap((g) => [g.head, ...g.chips])),
        tagEmpty, tagMore,
      ),
      unknown,
      others,
      h('details', {}, h('summary', {}, 'Tampilan'),
        h('div', {}, toggle('Filter aktif', 'on'), toggle('Redupkan judul yang tidak cocok, jangan sembunyikan', 'dim'),
          toggle('Tampilkan status baca di sampul', 'badge'), ...extraDisplay)),
      h('details', {}, h('summary', {}, 'Akun'), account, login.form),
    ),
  );

  function minutesAgo(time) {
    const minutes = Math.round((Date.now() - time) / 60e3);
    return minutes < 1 ? 'baru saja' : `${minutes} menit lalu`;
  }

  function statusText({ status }) {
    if (status.loading) return 'Mengambil status baca...';
    if (status.error) return status.count === null ? `${status.error} Filter status diabaikan dulu.` : status.error;
    if (status.count === null) return 'Status baca diambil dari akun MangaDex saat filter ini dipakai.';
    return `${status.count.toLocaleString('id')} judul di library, diperbarui ${minutesAgo(status.at)}.`;
  }

  function render(next) {
    const first = !view;
    view = next;
    const { filter, stats, active, filtering } = view;
    const picked = (facet) => Object.keys(filter.pick[facet] || {}).length > 0;

    reset.hidden = !active;
    summary.textContent = !stats.total
      ? 'Tidak ada daftar judul di halaman ini'
      : filtering
        ? `${stats.shown} dari ${stats.total} judul cocok`
        : `${stats.total} judul di halaman ini${active ? ', filter dijeda' : ''}`;
    oldScript.hidden = !view.oldScript;
    // Jangan menimpa tulisan yang sedang diketik.
    if (text.getRootNode().activeElement !== text) text.value = filter.text;
    if (first) others.open = ['rating', 'pub', 'demo', 'lang'].some(picked);

    const notice = mdfEmptyNotice(view);
    jumpBox.hidden = !notice.visible;
    jumpText.textContent = notice.text;
    jumpButton.textContent = notice.button;
    jumpButton.hidden = !notice.canJump;

    const search = tagSearch.value.trim().toLowerCase();
    for (const { el: button, number, facet, value, label } of chips) {
      const pick = filter.pick[facet]?.[value] || 0;
      const count = stats.counts[facet]?.[value] || 0;
      button.dataset.pick = pick;
      button.setAttribute('aria-label', label + (pick === 1 ? ', wajib' : pick === -1 ? ', dikecualikan' : '') + `, ${count} di halaman ini`);
      number.textContent = count || '';
      if (facet === 'tag') button.hidden = search ? !label.toLowerCase().includes(search) : !(showAllTags || count || pick);
    }
    let visibleTags = 0;
    for (const group of tagGroups) {
      const visible = group.chips.filter((c) => !c.hidden).length;
      group.head.hidden = !visible;
      visibleTags += visible;
    }
    tagEmpty.hidden = visibleTags > 0;
    tagEmpty.textContent = search ? 'Tidak ada tag dengan nama itu.' : 'Belum ada tag yang terbaca di halaman ini.';
    tagMore.hidden = !!search;
    tagMore.textContent = showAllTags ? 'Hanya tag di halaman ini' : `Tampilkan semua ${Object.values(mdfTags).flat().length} tag`;
    for (const mode of modes) mode.el.setAttribute('aria-pressed', String(filter.tagMode === mode.value));
    for (const { box, key } of toggles) box.checked = filter[key];

    statusNote.textContent = statusText(view);
    statusNote.classList.toggle('bad', !!view.status.error && picked('status'));
    statusReload.hidden = view.status.loading || (view.status.count === null && !view.status.error);
    unknown.hidden = !stats.unknown;
    unknown.textContent = `${stats.unknown} judul tetap ditampilkan karena datanya belum lengkap.`;
    account.textContent = view.account.site
      ? 'Memakai sesi login MangaDex di browser ini. API client di bawah hanya cadangan.'
      : view.account.client
        ? `Memakai API client atas nama ${view.account.client.name}.`
        : 'Cukup login di mangadex.org. Kalau tidak ingin login di situs, buat personal API client di Settings, API Clients, lalu isi di sini.';
    login.render(view);
  }

  return { el, header, render };
}

// Panel melayang di halaman: bisa digeser, diubah ukurannya, dan diminimalkan menjadi tombol kecil.
// Posisi disimpan sebagai jarak dari kanan dan atas layar, dipakai bersama oleh panel dan tombol kecilnya.

const mdfWindowCss = `
  :host {
    all: initial; position: fixed; z-index: 50; color: var(--fg);
    font: 400 14px/1.45 var(--mdf-font, system-ui, sans-serif);
  }
  .pill {
    display: flex; align-items: center; gap: 8px; height: 44px; padding: 0 16px; background: var(--raised); border-radius: 6px;
    font-weight: 600; white-space: nowrap; box-shadow: 0 4px 14px rgb(0 0 0 / .35); touch-action: none; user-select: none;
  }
  .pill:hover { background: var(--hover); }
  .pill.active { background: var(--primary); color: var(--on-primary); }
  .pill svg { width: 18px; height: 18px; }

  .notice {
    position: absolute; right: 0; bottom: calc(100% + 10px); width: min(300px, calc(100vw - 32px)); padding: 12px 14px;
    background: var(--surface); border-radius: 6px; box-shadow: 0 4px 14px rgb(0 0 0 / .35);
  }
  .notice.below { bottom: auto; top: calc(100% + 10px); }
  .notice.left { right: auto; left: 0; }
  .notice p { margin: 0 0 10px; }
  .notice p:last-child, .notice p:has(+ [hidden]) { margin: 0; }

  .panel {
    width: min(372px, calc(100vw - 32px)); height: min(720px, calc(100dvh - 32px));
    border: 1px solid var(--raised); border-radius: 8px; box-shadow: 0 8px 32px rgb(0 0 0 / .45);
  }
  header { cursor: move; touch-action: none; user-select: none; }
  .edge { position: absolute; touch-action: none; }
  .edge.n, .edge.s { left: 10px; right: 10px; height: 8px; cursor: ns-resize; }
  .edge.w, .edge.e { top: 10px; bottom: 10px; width: 8px; cursor: ew-resize; }
  .edge.n { top: -5px; } .edge.s { bottom: -5px; } .edge.w { left: -5px; } .edge.e { right: -5px; }
  .edge.nw, .edge.ne, .edge.sw, .edge.se { width: 16px; height: 16px; }
  .edge.nw { top: -5px; left: -5px; cursor: nwse-resize; } .edge.se { bottom: -5px; right: -5px; cursor: nwse-resize; }
  .edge.ne { top: -5px; right: -5px; cursor: nesw-resize; } .edge.sw { bottom: -5px; left: -5px; cursor: nesw-resize; }
`;

// place: { open, right, top, w, h }, objek yang sama dengan yang disimpan core.js. save dipanggil setelah berubah.
function mdfCreateWindow({ act, canAttach, place, save }) {
  const h = mdfH;
  const GAP = 8;
  const MIN_W = 300;
  const MIN_H = 240;
  const clamp = (value, max, min = GAP) => Math.max(min, Math.min(value, max));
  const viewport = () => ({ vw: document.documentElement.clientWidth, vh: window.innerHeight });

  const host = h('div', { id: 'md-filter-host' });
  const root = host.attachShadow({ mode: 'open' });
  // MangaDex mendengarkan pintasan keyboard dan gestur geser (membuka menu samping) di seluruh halaman.
  // Mengetik di panel atau menggeser panel tidak boleh ikut memicunya.
  const isolated = [
    'keydown', 'keyup', 'keypress',
    'pointerdown', 'pointermove', 'pointerup', 'pointercancel',
    'mousedown', 'mousemove', 'mouseup',
    'touchstart', 'touchmove', 'touchend', 'touchcancel',
  ];
  for (const type of isolated) host.addEventListener(type, (e) => e.stopPropagation(), { passive: true });

  let dragged = false;
  const pillText = h('span');
  const pill = h('button', {
    type: 'button', className: 'pill', title: 'Buka panel filter, geser untuk memindahkan',
    onclick: () => !dragged && setOpen(true),
  }, mdfIcon('funnel'), pillText);

  const noticeText = h('p', { role: 'status' });
  const noticeButton = h('button', { type: 'button', className: 'btn', onclick: () => act('jump') });
  const notice = h('div', { className: 'notice' }, noticeText, noticeButton);

  const panel = mdfCreatePanel({
    act: (name, data) => (name === 'minimize' ? setOpen(false) : act(name, data)),
    tools: [
      ...(canAttach ? [{ icon: 'attach', label: 'Tempel lagi ke ikon ekstensi', text: 'Tempel', action: 'attach' }] : []),
      { icon: 'minimize', label: 'Kecilkan panel menjadi tombol', action: 'minimize' },
    ],
    extraDisplay: [h('button', { type: 'button', className: 'link more', onclick: resetPlace }, 'Kembalikan posisi dan ukuran panel')],
  });
  panel.el.setAttribute('role', 'dialog');
  panel.el.setAttribute('aria-label', 'Filter judul MangaDex');
  const edges = ['n', 's', 'w', 'e', 'nw', 'ne', 'sw', 'se'].map((dir) => h('div', { className: `edge ${dir}` }));

  root.addEventListener('keydown', (e) => e.key === 'Escape' && setOpen(false));
  root.append(h('style', {}, mdfPanelCss + mdfWindowCss), notice, pill, panel.el, ...edges);

  // Pasang posisi dan ukuran, selalu di dalam layar walau jendela browser mengecil.
  function layout() {
    const { vw, vh } = viewport();
    panel.el.style.width = place.w ? clamp(place.w, vw - 2 * GAP, 0) + 'px' : '';
    panel.el.style.height = place.h ? clamp(place.h, vh - 2 * GAP, 0) + 'px' : '';
    const { offsetWidth: w, offsetHeight: hgt } = host;
    // Posisi awal: kanan bawah, tombol kecil sedikit lebih tinggi supaya tidak menutupi lencana reCAPTCHA.
    const right = clamp(place.right ?? 16, vw - w - GAP);
    const top = clamp(place.top ?? vh - hgt - (panel.el.hidden ? 88 : 16), vh - hgt - GAP);
    host.style.right = right + 'px';
    host.style.top = top + 'px';
    notice.classList.toggle('below', top < 160);
    notice.classList.toggle('left', vw - right < 320);
  }

  // Begitu tombol berpindah, titik awal klik ada di atas halaman. Kalau di situ ada link judul, browser akan
  // mulai menyeret link itu dan membatalkan gerakan kita, jadi drag bawaan dimatikan selama menggeser.
  const blockNativeDrag = (event) => event.preventDefault();

  function drag(handle, onMove) {
    handle.addEventListener('pointerdown', (event) => {
      const control = event.target.closest('button, input');
      if (event.button !== 0 || (control && control !== handle)) return;
      const from = host.getBoundingClientRect();
      const before = { ...place };
      handle.setPointerCapture(event.pointerId);
      window.addEventListener('dragstart', blockNativeDrag, true);
      dragged = false;

      const move = (e) => {
        const dx = e.clientX - event.clientX;
        const dy = e.clientY - event.clientY;
        if (!dragged && Math.hypot(dx, dy) < 4) return;
        dragged = true;
        onMove(dx, dy, from);
        layout();
      };
      const end = (e) => {
        handle.removeEventListener('pointermove', move);
        handle.removeEventListener('pointerup', end);
        handle.removeEventListener('pointercancel', end);
        window.removeEventListener('dragstart', blockNativeDrag, true);
        if (!dragged) return;
        if (e.type === 'pointercancel') Object.assign(place, { right: undefined, top: undefined, w: undefined, h: undefined }, before);
        else {
          // Simpan posisi yang benar-benar tampil, bukan yang sudah melewati tepi layar.
          place.right = parseFloat(host.style.right);
          place.top = parseFloat(host.style.top);
          save();
        }
        layout();
        // Klik setelah menggeser tombol kecil tidak boleh membuka panel.
        setTimeout(() => (dragged = false));
      };
      handle.addEventListener('pointermove', move);
      handle.addEventListener('pointerup', end);
      handle.addEventListener('pointercancel', end);
    });
  }

  const moveBy = (dx, dy, from) => {
    place.right = viewport().vw - from.right - dx;
    place.top = from.top + dy;
  };
  drag(pill, moveBy);
  drag(panel.header, moveBy);

  for (const edge of edges) {
    const dir = edge.classList[1];
    drag(edge, (dx, dy, from) => {
      const { vw, vh } = viewport();
      let { left, right, top, bottom } = from;
      if (dir.includes('w')) left = clamp(left + dx, right - MIN_W);
      if (dir.includes('e')) right = clamp(right + dx, vw - GAP, left + MIN_W);
      if (dir.includes('n')) top = clamp(top + dy, bottom - MIN_H);
      if (dir.includes('s')) bottom = clamp(bottom + dy, vh - GAP, top + MIN_H);
      Object.assign(place, { w: right - left, h: bottom - top, right: vw - right, top });
    });
  }

  function resetPlace() {
    for (const key of ['right', 'top', 'w', 'h']) delete place[key];
    save();
    layout();
  }

  function setOpen(open) {
    if (place.open === open) return;
    place.open = open;
    save();
    act('render');
    (open ? panel.el.querySelector('[data-action=minimize]') : pill).focus({ preventScroll: true });
  }

  window.addEventListener('resize', layout);

  // floating = false: panel sedang menempel di ekstensi, halaman hanya menampilkan pemberitahuan.
  function render(view, floating) {
    const open = floating && !!place.open;
    host.toggleAttribute('data-light', view.theme.light);
    host.style.setProperty('--mdf-font', getComputedStyle(document.body).fontFamily);

    panel.el.hidden = !open;
    for (const edge of edges) edge.hidden = !open;
    pill.hidden = !floating || open || !view.stats.total;
    pill.classList.toggle('active', view.filtering);
    pillText.textContent = view.filtering ? `${view.stats.shown} dari ${view.stats.total}` : view.active ? 'Filter dijeda' : 'Filter';

    const empty = mdfEmptyNotice(view);
    notice.hidden = open || !empty.visible;
    noticeText.textContent = empty.text;
    noticeButton.textContent = empty.button;
    noticeButton.hidden = !empty.canJump;

    if (open) panel.render(view);
    layout();
  }

  return { host, render, toggle: () => setOpen(!place.open) };
}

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
