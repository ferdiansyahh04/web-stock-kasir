# Web Stok & Kasir

Aplikasi web manajemen stok dan kasir (POS) untuk toko komputer, aksesoris, HP, dan minimarket / kelontong skala kecil-menengah.

## Fitur Utama

- **Autentikasi** dengan JWT + bcrypt, role-based (admin, kasir, gudang)
- **Manajemen Produk**: kategori, satuan, barcode, harga beli & jual, stok minimum
- **Manajemen Stok**: stok masuk/keluar, riwayat mutasi, alert stok rendah
- **Kasir / POS**: cari barcode/nama, keranjang, hitung kembalian, struk
- **Supplier & Pembelian**: data supplier, purchase order, penerimaan barang
- **Laporan**: penjualan harian/bulanan, laba kotor, produk hampir habis
- **Manajemen Karyawan** (admin): tambah/edit/nonaktifkan, reset password
- **Activity Log**: audit trail setiap aksi penting

## Struktur Project

```
web-stock-kasir/
├── backend/          Express + Prisma API
├── frontend/         React + Vite UI
├── docker-compose.yml
└── README.md
```

## Quick Start (Development)

Butuh: Node.js 18+, npm

### 1. Backend

```bash
cd backend
cp .env.example .env
npm install
npx prisma migrate dev --name init
npm run seed
npm run dev
```

Backend jalan di `http://localhost:4000`.

Akun default hasil seed:
- admin / admin123
- kasir / kasir123
- gudang / gudang123

### 2. Frontend

```bash
cd frontend
cp .env.example .env
npm install
npm run dev
```

Frontend jalan di `http://localhost:5173`.

## Deploy (Production)

Lihat [DEPLOY.md](./DEPLOY.md) untuk panduan deploy lengkap (Docker, Railway, Render, VPS).

## Teknologi

| Area | Stack |
|---|---|
| Backend | Node.js, Express, Prisma, SQLite (default) / PostgreSQL |
| Frontend | React 18, Vite, Tailwind CSS, React Router, Zustand, Axios |
| Auth | JWT, bcrypt |
| Deploy | Docker, docker-compose |

## Lisensi

MIT
