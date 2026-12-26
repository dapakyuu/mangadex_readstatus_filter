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
