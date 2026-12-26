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
