import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcrypt';

const prisma = new PrismaClient();

async function main() {
  console.log('Seeding database...');

  const rounds = parseInt(process.env.BCRYPT_ROUNDS || '10', 10);

  // Users
  const users = [
    { name: 'Administrator', username: 'admin', password: 'admin123', role: 'admin' },
    { name: 'Kasir Satu', username: 'kasir', password: 'kasir123', role: 'kasir' },
    { name: 'Staf Gudang', username: 'gudang', password: 'gudang123', role: 'gudang' },
  ];

  for (const u of users) {
    const hash = await bcrypt.hash(u.password, rounds);
    await prisma.user.upsert({
      where: { username: u.username },
      update: {},
      create: {
        name: u.name,
        username: u.username,
        password: hash,
        role: u.role,
        isActive: true,
      },
    });
  }

  // Categories
  const categories = ['Laptop & PC', 'Aksesoris', 'HP & Tablet', 'Spare Part', 'Kelontong'];
  for (const name of categories) {
    await prisma.category.upsert({
      where: { name },
      update: {},
      create: { name },
    });
  }

  const aksesoris = await prisma.category.findUnique({ where: { name: 'Aksesoris' } });
  const kelontong = await prisma.category.findUnique({ where: { name: 'Kelontong' } });
  const hp = await prisma.category.findUnique({ where: { name: 'HP & Tablet' } });

  // Products (contoh)
  const products = [
    { sku: 'AKS-001', name: 'Mouse Wireless Logitech M185', unit: 'pcs', costPrice: 120000, sellPrice: 165000, stock: 25, minStock: 5, categoryId: aksesoris.id, barcode: '8991234567001' },
    { sku: 'AKS-002', name: 'Keyboard USB Standar', unit: 'pcs', costPrice: 75000, sellPrice: 120000, stock: 15, minStock: 3, categoryId: aksesoris.id, barcode: '8991234567002' },
    { sku: 'AKS-003', name: 'Kabel HDMI 1.5m', unit: 'pcs', costPrice: 25000, sellPrice: 45000, stock: 40, minStock: 10, categoryId: aksesoris.id, barcode: '8991234567003' },
    { sku: 'HP-001', name: 'Charger Type-C 20W', unit: 'pcs', costPrice: 45000, sellPrice: 85000, stock: 20, minStock: 5, categoryId: hp.id, barcode: '8991234567004' },
    { sku: 'KLT-001', name: 'Indomie Goreng', unit: 'pcs', costPrice: 2800, sellPrice: 3500, stock: 100, minStock: 20, categoryId: kelontong.id, barcode: '8992388101011' },
    { sku: 'KLT-002', name: 'Aqua Botol 600ml', unit: 'pcs', costPrice: 3000, sellPrice: 4000, stock: 50, minStock: 10, categoryId: kelontong.id, barcode: '8998009100015' },
    { sku: 'KLT-003', name: 'Teh Botol Sosro 450ml', unit: 'pcs', costPrice: 4500, sellPrice: 6000, stock: 30, minStock: 10, categoryId: kelontong.id, barcode: '8999999000011' },
  ];

  for (const p of products) {
    await prisma.product.upsert({
      where: { sku: p.sku },
      update: {},
      create: p,
    });
  }

  // Supplier contoh
  await prisma.supplier.upsert({
    where: { id: 1 },
    update: {},
    create: {
      name: 'PT Distributor Utama',
      contact: 'Budi',
      phone: '081234567890',
      address: 'Jl. Pasar Raya No. 12',
    },
  });

  console.log('Seeding selesai.');
  console.log('Login:');
  console.log('  admin  / admin123');
  console.log('  kasir  / kasir123');
  console.log('  gudang / gudang123');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
