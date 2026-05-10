// Bootstrap admin platform pertama.
// Dijalankan SEKALI via: SEED_ADMIN=true node prisma/bootstrap-platform-admin.js
// Mengambil env: PLATFORM_ADMIN_USERNAME, PLATFORM_ADMIN_NAME, PLATFORM_ADMIN_EMAIL.
// Password di-generate random, di-print ke stdout SEKALI (user harus simpan).
// Kalau admin pertama sudah ada, exit tanpa aksi.

import { rawPrisma as prisma } from '../src/lib/prisma.js';
import bcrypt from 'bcrypt';
import crypto from 'node:crypto';

async function main() {
  const existing = await prisma.platformAdmin.count();
  if (existing > 0) {
    console.log('[bootstrap-admin] Sudah ada admin platform, skip.');
    process.exit(0);
  }

  const username = (process.env.PLATFORM_ADMIN_USERNAME || 'ferdiansyah').toLowerCase();
  const name = process.env.PLATFORM_ADMIN_NAME || 'Platform Owner';
  const email = process.env.PLATFORM_ADMIN_EMAIL || null;

  // Random password 16 karakter alphanumeric
  const password = crypto.randomBytes(12).toString('base64')
    .replace(/[+/=]/g, '')
    .slice(0, 16);

  const hash = await bcrypt.hash(password, 10);

  const admin = await prisma.platformAdmin.create({
    data: { username, name, email, password: hash, role: 'owner' },
  });

  console.log('');
  console.log('==================================================================');
  console.log(' PLATFORM ADMIN PERTAMA BERHASIL DIBUAT');
  console.log('==================================================================');
  console.log(` Username : ${admin.username}`);
  console.log(` Name     : ${admin.name}`);
  console.log(` Email    : ${admin.email || '-'}`);
  console.log(` Password : ${password}    ← SIMPAN SEKARANG, hanya ditampilkan sekali!`);
  console.log(` Login    : https://admin.posiva.my.id/login`);
  console.log('==================================================================');
  console.log('');
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
