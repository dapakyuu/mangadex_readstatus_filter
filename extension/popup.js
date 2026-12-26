// Panel yang menempel di ikon ekstensi. Filter tetap bekerja di halaman; popup hanya menampilkan dan meneruskan klik.
(async () => {
  document.head.append(mdfH('style', {}, mdfPanelCss));

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const port = chrome.tabs.connect(tab.id, { name: 'mdf' });
  const panel = mdfCreatePanel({
    act(name, data) {
      port.postMessage({ name, data });
      if (name === 'detach') setTimeout(() => window.close(), 50);
    },
    tools: [{ icon: 'detach', label: 'Lepas menjadi panel melayang di halaman', text: 'Lepas', action: 'detach' }],
  });

  port.onMessage.addListener((view) => {
    for (const [name, value] of Object.entries(view.theme.vars)) {
      if (value) document.documentElement.style.setProperty(name, value);
    }
    document.documentElement.toggleAttribute('data-light', view.theme.light);
    if (!panel.el.isConnected) {
      document.body.append(panel.el);
      // Di layar pendek Chrome memotong popup dan menambah scrollbar kedua. Pas-kan tingginya setelah ukurannya tetap.
      setTimeout(() => {
        if (innerHeight > 200 && innerHeight < document.body.offsetHeight) document.body.style.height = innerHeight + 'px';
      }, 200);
    }
    panel.render(view);
  });

  port.onDisconnect.addListener(() => {
    void chrome.runtime.lastError;
    document.body.classList.add('small');
    document.body.replaceChildren(
      mdfH(
        'div', { className: 'missing' },
        mdfH('p', {}, 'Panel ini bekerja di tab mangadex.org. Kalau tab ini memang MangaDex, muat ulang dulu halamannya.'),
        mdfH('button', { type: 'button', className: 'btn main', onclick: () => chrome.tabs.create({ url: 'https://mangadex.org/titles' }) }, 'Buka MangaDex'),
      ),
    );
  });
})();
