// Menggabungkan kode ekstensi menjadi satu userscript: node build.mjs
import { readFileSync, writeFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8').replace(/\r\n/g, '\n').trimEnd();
const parts = ['userscript/header.txt', 'extension/hook.js', 'userscript/platform.js', 'extension/data.js', 'extension/panel.js', 'extension/window.js', 'extension/core.js'];
const out = 'MangaDex Read Status Filter-2.1.user.js';

writeFileSync(new URL(out, import.meta.url), parts.map(read).join('\n\n') + '\n');
console.log('Selesai:', out);
