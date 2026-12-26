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
