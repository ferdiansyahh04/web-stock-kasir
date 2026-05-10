// Seed multi-tenant: 2 tenant demo lengkap dengan user, kategori, produk, supplier.
// Tujuan: test isolasi (data tenant A tidak bocor ke tenant B).
//
// KEAMANAN: seed tidak auto-jalan di production. Set SEED_DEMO=true untuk inject
// data demo. Default: skip. Gunakan rawPrisma karena seed bersifat lintas-tenant.

import { rawPrisma as prisma } from '../src/lib/prisma.js';
import bcrypt from 'bcrypt';

if (process.env.SEED_DEMO !== 'true') {
  console.log('[seed] SEED_DEMO tidak di-set ke "true" → skip seeding demo.');
  console.log('[seed] Untuk inject data demo: SEED_DEMO=true node prisma/seed.js');
  process.exit(0);
}

const rounds = parseInt(process.env.BCRYPT_ROUNDS || '10', 10);

async function seedTenant({ slug, name, status, plan, users, categories, products, supplier }) {
  console.log(`\n--- Seeding tenant: ${slug} (${name}) ---`);

  const tenant = await prisma.tenant.upsert({
    where: { slug },
    update: { name, status, plan },
    create: { slug, name, status, plan },
  });

  const createdUsers = {};
  for (const u of users) {
    const hash = await bcrypt.hash(u.password, rounds);
    const user = await prisma.user.upsert({
      where: { tenantId_username: { tenantId: tenant.id, username: u.username } },
      update: { name: u.name, role: u.role, isActive: true },
      create: {
        tenantId: tenant.id,
        name: u.name,
        username: u.username,
        password: hash,
        role: u.role,
        isActive: true,
      },
    });
    createdUsers[u.username] = user;
  }

  const owner = createdUsers.admin;
  if (owner && !tenant.ownerUserId) {
    await prisma.tenant.update({ where: { id: tenant.id }, data: { ownerUserId: owner.id } });
  }

  const catByName = {};
  for (const name of categories) {
    const cat = await prisma.category.upsert({
      where: { tenantId_name: { tenantId: tenant.id, name } },
      update: {},
      create: { tenantId: tenant.id, name },
    });
    catByName[name] = cat;
  }

  for (const p of products) {
    const cat = catByName[p.category];
    await prisma.product.upsert({
      where: { tenantId_sku: { tenantId: tenant.id, sku: p.sku } },
      update: {
        name: p.name,
        unit: p.unit,
        costPrice: p.costPrice,
        sellPrice: p.sellPrice,
        stock: p.stock,
        minStock: p.minStock,
        barcode: p.barcode || null,
        categoryId: cat?.id ?? null,
      },
      create: {
        tenantId: tenant.id,
        sku: p.sku,
        name: p.name,
        unit: p.unit,
        costPrice: p.costPrice,
        sellPrice: p.sellPrice,
        stock: p.stock,
        minStock: p.minStock,
        barcode: p.barcode || null,
        categoryId: cat?.id ?? null,
      },
    });
  }

  if (supplier) {
    const existing = await prisma.supplier.findFirst({
      where: { tenantId: tenant.id, name: supplier.name },
    });
    if (!existing) {
      await prisma.supplier.create({
        data: {
          tenantId: tenant.id,
          name: supplier.name,
          contact: supplier.contact,
          phone: supplier.phone,
          address: supplier.address,
        },
      });
    }
  }

  console.log(`  Tenant ${slug} ready (id=${tenant.id}).`);
}

async function main() {
  console.log('Seeding database (multi-tenant)...');

  await seedTenant({
    slug: 'demo-toko-a',
    name: 'Toko A Komputer',
    status: 'ACTIVE',
    plan: 'PRO',
    users: [
      { name: 'Administrator Toko A', username: 'admin', password: 'admin123', role: 'admin' },
      { name: 'Kasir Toko A', username: 'kasir', password: 'kasir123', role: 'kasir' },
      { name: 'Gudang Toko A', username: 'gudang', password: 'gudang123', role: 'gudang' },
    ],
    categories: ['Laptop & PC', 'Aksesoris', 'HP & Tablet', 'Spare Part'],
    products: [
      { sku: 'AKS-001', name: 'Mouse Wireless Logitech M185', unit: 'pcs', costPrice: 120000, sellPrice: 165000, stock: 25, minStock: 5, category: 'Aksesoris', barcode: '8991234567001' },
      { sku: 'AKS-002', name: 'Keyboard USB Standar',         unit: 'pcs', costPrice: 75000,  sellPrice: 120000, stock: 15, minStock: 3, category: 'Aksesoris', barcode: '8991234567002' },
      { sku: 'AKS-003', name: 'Kabel HDMI 1.5m',              unit: 'pcs', costPrice: 25000,  sellPrice: 45000,  stock: 40, minStock: 10, category: 'Aksesoris', barcode: '8991234567003' },
      { sku: 'HP-001',  name: 'Charger Type-C 20W',           unit: 'pcs', costPrice: 45000,  sellPrice: 85000,  stock: 20, minStock: 5, category: 'HP & Tablet', barcode: '8991234567004' },
    ],
    supplier: {
      name: 'PT Distributor Komputer Utama',
      contact: 'Budi',
      phone: '081234567890',
      address: 'Jl. Pasar Raya No. 12',
    },
  });

  await seedTenant({
    slug: 'demo-toko-b',
    name: 'Toko B Minimarket',
    status: 'ACTIVE',
    plan: 'FREE',
    users: [
      { name: 'Administrator Toko B', username: 'admin', password: 'admin123', role: 'admin' },
      { name: 'Kasir Toko B', username: 'kasir', password: 'kasir123', role: 'kasir' },
      { name: 'Gudang Toko B', username: 'gudang', password: 'gudang123', role: 'gudang' },
    ],
    categories: ['Kelontong', 'Minuman', 'Makanan Ringan'],
    products: [
      { sku: 'KLT-001', name: 'Indomie Goreng',         unit: 'pcs', costPrice: 2800, sellPrice: 3500, stock: 100, minStock: 20, category: 'Kelontong', barcode: '8992388101011' },
      { sku: 'MNM-001', name: 'Aqua Botol 600ml',       unit: 'pcs', costPrice: 3000, sellPrice: 4000, stock: 50,  minStock: 10, category: 'Minuman', barcode: '8998009100015' },
      { sku: 'MNM-002', name: 'Teh Botol Sosro 450ml',  unit: 'pcs', costPrice: 4500, sellPrice: 6000, stock: 30,  minStock: 10, category: 'Minuman', barcode: '8999999000011' },
    ],
    supplier: {
      name: 'CV Sembako Sukses',
      contact: 'Siti',
      phone: '081298765432',
      address: 'Jl. Pasar Minggu No. 5',
    },
  });

  console.log('\nSeeding selesai.');
  console.log('Login:');
  console.log('  demo-toko-a / admin  / admin123');
  console.log('  demo-toko-b / admin  / admin123');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
