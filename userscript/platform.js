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
