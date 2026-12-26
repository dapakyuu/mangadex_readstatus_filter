// Penyimpanan, jaringan, dan popup versi ekstensi. Padanannya untuk userscript: userscript/platform.js.
const mdfPlatform = (() => {
  // Gagal hanya kalau ekstensi baru dimuat ulang dan tab ini masih memakai script lama.
  const tell = async (message) => {
    try {
      await chrome.runtime.sendMessage(message);
    } catch {
      // Tab perlu dimuat ulang. Tidak ada yang bisa dilakukan dari sini.
    }
  };
  return {
    load: async (keys) => chrome.storage.local.get(keys),
    save: async (data) => chrome.storage.local.set(data),
    async request(url, { method = 'GET', headers = {}, body } = {}) {
      const res = await fetch(url, { method, headers, body, credentials: 'omit' });
      return { status: res.status, json: await res.json().catch(() => null) };
    },
    onToggle(callback) {
      chrome.runtime.onMessage.addListener((message) => {
        if (message === 'mdf:toggle') callback();
      });
    },
    popup: {
      badge: (text) => tell({ type: 'badge', text }),
      open: () => tell({ type: 'open-popup' }),
      onConnect(callback) {
        chrome.runtime.onConnect.addListener((port) => {
          if (port.name === 'mdf') callback(port);
        });
      },
    },
  };
})();
