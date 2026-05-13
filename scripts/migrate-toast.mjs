// One-off migration: ganti `toast.error(err.response?.data?.message || 'X')`
// jadi `toastApiError(err, 'X')`, dan pastikan import-nya ada.
//
// Dipakai sekali setelah menambahkan helper `toastApiError` di src/lib/api.js
// supaya semua page konsisten pakai helper (auto-dedupe + skip plan-error).
//
// Jalankan: node scripts/migrate-toast.mjs

import { readdirSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';

const root = new URL('../frontend/src/', import.meta.url).pathname.replace(/^\//, '');

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) yield* walk(full);
    else yield full;
  }
}

let modified = 0;

for (const file of walk(root)) {
  if (!['.jsx', '.js'].includes(extname(file))) continue;

  let content = readFileSync(file, 'utf8');
  const orig = content;

  // Ganti pola: toast.error(<var>.response?.data?.message || 'X')
  content = content.replace(
    /toast\.error\(\s*(err|e)\.response\?\.data\?\.message\s*\|\|\s*'([^']*)'\s*\)/g,
    (_m, v, msg) => `toastApiError(${v}, '${msg}')`
  );

  if (content === orig) continue;

  // Pastikan import toastApiError ada (file kemungkinan besar sudah import api dari '../lib/api').
  if (content.includes('toastApiError')) {
    content = content.replace(
      /import api from (['"])(\.\.\/lib\/api)\1;/,
      (_m, q, path) => `import api, { toastApiError } from ${q}${path}${q};`
    );
  }

  writeFileSync(file, content);
  console.log('Updated:', file.replace(root, ''));
  modified++;
}

console.log(`\nTotal file diubah: ${modified}`);
