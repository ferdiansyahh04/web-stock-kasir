# Design — SaaS Multi-Tenant

## Keputusan Arsitektur

| Aspek | Pilihan | Alasan |
|---|---|---|
| Pola multi-tenancy | Shared DB, shared schema, `tenantId` per row | Hemat, mudah dioperasikan, cocok untuk ratusan-ribuan tenant kecil. |
| Database | PostgreSQL | Satu-satunya pilihan realistis untuk multi-tenant produksi. SQLite tidak scale. |
| Resolusi tenant (authenticated) | Dari JWT | Satu-satunya sumber terpercaya untuk endpoint setelah login. |
| Resolusi tenant (public: login/signup lookup) | Body > header `X-Tenant-Slug` > query `?tenant=slug` > subdomain | Fleksibel, tidak mengikat satu strategi URL. |
| Strategi URL | Subdomain-based (utama) + path-based fallback | Subdomain: `tokojaya.app.com`. Fallback path: `/t/tokojaya/...` untuk dev/local. |
| Enforcement isolasi | Prisma client extension (`$extends`) wrap semua query dengan AsyncLocalStorage | Developer tidak perlu manual filter; lupa = tetap aman. |
| Autentikasi | JWT (sudah ada) + tambahan claim `tenantId`, `tenantSlug` | Minim perubahan. |
| Billing | Di luar Tahap 1 | Diletakkan kolom `plan`, `status`, `trialEndsAt` supaya siap. |

## Skema Data (Prisma)

### Tambahan model

```prisma
model Tenant {
  id            Int       @id @default(autoincrement())
  slug          String    @unique            // lowercase, URL-safe
  name          String
  plan          String    @default("TRIAL")  // TRIAL | FREE | PRO (ekstensibel)
  status        String    @default("TRIAL")  // TRIAL | ACTIVE | SUSPENDED | CANCELLED
  trialEndsAt   DateTime?
  ownerUserId   Int?      // FK ke User setelah owner dibuat (nullable dulu saat seed)
  contactEmail  String?
  contactPhone  String?
  createdAt     DateTime  @default(now())
  updatedAt     DateTime  @updatedAt

  users             User[]
  categories        Category[]
  products          Product[]
  suppliers         Supplier[]
  purchaseOrders    PurchaseOrder[]
  purchaseOrderItems PurchaseOrderItem[]
  transactions      Transaction[]
  transactionItems  TransactionItem[]
  stockMovements    StockMovement[]
  activityLogs      ActivityLog[]

  @@index([status])
}
```

### Perubahan model eksisting

Setiap model operasional mendapat:

```prisma
tenantId   Int
tenant     Tenant @relation(fields: [tenantId], references: [id])

@@index([tenantId])
```

Perubahan unique constraint:

- `User`:
  - hapus `username @unique`
  - tambah `@@unique([tenantId, username])`
- `Product`:
  - hapus `sku @unique`, `barcode @unique`
  - tambah `@@unique([tenantId, sku])`, `@@unique([tenantId, barcode])`
- `Category`:
  - hapus `name @unique`
  - tambah `@@unique([tenantId, name])`
- `PurchaseOrder`:
  - hapus `code @unique`
  - tambah `@@unique([tenantId, code])`
- `Transaction`:
  - hapus `code @unique`
  - tambah `@@unique([tenantId, code])`

Model yang **tidak** butuh `tenantId` langsung (karena sudah terhubung via parent):
- `TransactionItem` → punya `transactionId`. Secara teori cukup, tapi **tetap tambahkan `tenantId`** supaya query cross-table aman dan denorm mempermudah audit.
- `PurchaseOrderItem` → sama alasannya.
- `StockMovement` → tambahkan `tenantId`.

Denorm `tenantId` di tabel child adalah tradeoff sengaja: sedikit redundansi, tapi jauh lebih aman dari pola query yang lupa join.

### Integritas tambahan

- Semua FK yang cross-model dalam satu tenant harus diverifikasi di level aplikasi/middleware bahwa `other.tenantId == current.tenantId`. Contoh: saat membuat `Transaction` dengan `productId`, sistem memastikan produk tersebut juga di tenant yang sama. Ini otomatis ter-handle kalau Prisma extension meng-inject `where.tenantId` di semua `findUnique`/`findMany`/`update`.

## Resolusi Tenant

Alur per request:

1. Request masuk.
2. Kalau ada header `Authorization: Bearer <token>`:
   - Verifikasi JWT → `payload.tenantId`, `payload.tenantSlug`.
   - Muat `Tenant` dari cache/db. Cek `status`.
   - Set `req.tenantId`, `req.tenant`.
3. Kalau endpoint publik yang perlu tenant (login, signup lookup):
   - Ambil slug dari body/header/query (prioritas seperti di requirements).
   - Muat tenant dari DB via `findUnique({ where: { slug } })`.
   - Set `req.tenant` (tanpa `req.user`).
4. Simpan `tenantId` ke AsyncLocalStorage (ALS) sehingga Prisma extension bisa baca tanpa diteruskan manual ke setiap fungsi.

### Cache tenant

Cache sederhana in-memory (Map + TTL 60 detik) untuk menghindari query `Tenant` setiap request. Invalidasi cache saat status berubah (suspend, cancel). Untuk deployment multi-instance nanti, ganti dengan Redis.

## Middleware Chain Baru

```
helmet → cors → rate-limit global → morgan(tenant-aware)
  → resolveTenant (authenticated: dari JWT; publik: dari body/header/query bila endpoint publik yang memerlukan)
  → enforceTenantStatus (jika ada req.tenant, blokir kalau SUSPENDED/CANCELLED atau TRIAL expired)
  → authenticate (untuk route private)
  → authorize(...)
  → handler
```

Penting: `resolveTenant` harus membungkus handler di dalam `tenantContext.run({ tenantId }, next)` (AsyncLocalStorage), bukan sekadar set `req.tenantId`, supaya Prisma extension yang dipanggil dari dalam service bisa membaca context.

## Prisma Client Extension (inti isolasi)

File baru: `backend/src/lib/prisma.js` diperluas menjadi:

- Ekspor `prisma` base (dipakai terbatas: migrasi, signup tenant, cron).
- Ekspor `tenantPrisma`: hasil `prisma.$extends(...)` yang **otomatis menambahkan `tenantId`** pada:
  - `where` di `findFirst`, `findMany`, `findUnique` (di-rewrite ke `findFirst` kalau perlu), `update`, `updateMany`, `delete`, `deleteMany`, `count`, `aggregate`, `groupBy`.
  - `data` di `create`, `createMany`, dan nested `create`.
- Sumber `tenantId` dari AsyncLocalStorage (`tenantContext`).
- Kalau context kosong saat memanggil `tenantPrisma` → throw error eksplisit. Menghindari kerusakan silent.
- Model `Tenant` dikecualikan dari ekstensi (tidak di-scope oleh dirinya sendiri).

Daftar model yang kena ekstensi: `User`, `Category`, `Product`, `StockMovement`, `Supplier`, `PurchaseOrder`, `PurchaseOrderItem`, `Transaction`, `TransactionItem`, `ActivityLog`.

### Contoh struktur

```js
// lib/tenantContext.js
import { AsyncLocalStorage } from 'node:async_hooks';
export const tenantContext = new AsyncLocalStorage();
export const getTenantId = () => tenantContext.getStore()?.tenantId ?? null;

// lib/prisma.js
import { PrismaClient } from '@prisma/client';
import { getTenantId } from './tenantContext.js';

const base = new PrismaClient();
const SCOPED = ['User','Category','Product','StockMovement','Supplier',
  'PurchaseOrder','PurchaseOrderItem','Transaction','TransactionItem','ActivityLog'];

export const tenantPrisma = base.$extends({
  query: {
    $allModels: {
      async $allOperations({ model, operation, args, query }) {
        if (!SCOPED.includes(model)) return query(args);
        const tid = getTenantId();
        if (!tid) throw new Error(`tenantId tidak ada di context untuk ${model}.${operation}`);

        // Inject where
        if (['findFirst','findMany','findUnique','update','updateMany','delete','deleteMany','count','aggregate','groupBy'].includes(operation)) {
          // findUnique yang pakai non-tenant key perlu di-rewrite ke findFirst
          if (operation === 'findUnique') {
            return base[model[0].toLowerCase()+model.slice(1)].findFirst({
              ...args,
              where: { ...args.where, tenantId: tid },
            });
          }
          args.where = { ...(args.where || {}), tenantId: tid };
        }
        // Inject data
        if (operation === 'create') {
          args.data = { ...args.data, tenantId: tid };
        }
        if (operation === 'createMany') {
          args.data = args.data.map((d) => ({ ...d, tenantId: tid }));
        }
        return query(args);
      },
    },
  },
});

export default tenantPrisma;
export { base as rawPrisma };
```

Catatan: semua route yang sekarang `import prisma from '../lib/prisma.js'` tetap bekerja karena default export berubah jadi `tenantPrisma`. Endpoint khusus (signup, job sistem) yang memang perlu lintas-tenant wajib `import { rawPrisma }`.

## Signup Tenant (endpoint publik)

`POST /api/public/signup`

Alur atomic dalam `rawPrisma.$transaction`:

1. Validasi input dengan zod.
2. Normalisasi slug: lowercase, ganti spasi dengan `-`, strip karakter ilegal.
3. Cek slug tidak di-reserved dan belum terpakai → `409` jika ada.
4. Buat `Tenant` dengan `status=TRIAL`, `trialEndsAt=now + TRIAL_DAYS`.
5. Hash password owner (bcrypt rounds sesuai env).
6. Buat `User` dengan `role=admin`, `tenantId=<tenantId>`, `mustChangePwd=false`.
7. Update `Tenant.ownerUserId` ke user tersebut.
8. (Opsional) Seed kategori default: "Umum".
9. Buat `ActivityLog` `tenant_signup`.
10. Generate JWT dengan `tenantId`, `tenantSlug`, user info.
11. Response `{ token, user, tenant }`.

Rate limit: 20 signup per jam per IP.

## Login Multi-Tenant

Perubahan di `POST /api/auth/login`:

- Input baru: `slug` (wajib), `username`, `password`.
- Flow:
  1. Resolve tenant dari slug → 401 generic kalau tidak ada.
  2. Cek `tenant.status` tidak `CANCELLED` → 403.
  3. Cari user `findFirst({ where: { tenantId, username } })`.
  4. Verifikasi password seperti sekarang.
  5. JWT payload: `{ id, username, role, name, tenantId, tenantSlug }`.
- Rate limit: composite key `${ip}:${slug}` (masih global limiter 60/menit + login limiter 10/15m per composite).

## Enforcement Status Tenant

`middleware/enforceTenantStatus.js`:

- `CANCELLED`: semua endpoint kecuali `GET /api/auth/me` dan `POST /api/auth/logout` → 403.
- `SUSPENDED`: semua write endpoint → 403. Read endpoint diizinkan (supaya user bisa ekspor data).
- `TRIAL` dengan `trialEndsAt < now`: perlakukan sama seperti `SUSPENDED`.
- `TRIAL` aktif & `ACTIVE`: jalan normal.

Daftar method write: `POST`, `PUT`, `PATCH`, `DELETE`. Ada allow-list kecil untuk operasi self-service seperti `POST /api/auth/logout` dan endpoint billing (Tahap 2).

Frontend wajib membaca `tenant.status` dari `/api/auth/me` response untuk menampilkan banner.

## Perubahan Endpoint

| Endpoint | Perubahan |
|---|---|
| `POST /api/public/signup` | Baru. |
| `GET /api/public/tenant/:slug` | Baru. Cek eksistensi tenant untuk UI login. Response minimal: `{ name, slug, status }`. |
| `POST /api/auth/login` | Tambah field `slug` wajib. |
| `GET /api/auth/me` | Tambah `tenant` dalam response. |
| Semua endpoint private lain | Tidak berubah kontrak publik, tapi di-wrap oleh `resolveTenant` + `tenantPrisma`. |

## Frontend

Perubahan `frontend/src/store/auth.js`:

```js
{
  token, user, tenant: { id, slug, name, status, trialEndsAt, plan },
  login(token, user, tenant),
  setTenant(tenant),
  logout(),
}
```

Halaman baru:
- `/signup` — form daftar toko.
- `/login` — ditambah field "Kode Toko" (slug), auto-fill dari subdomain bila ada.

Util baru `frontend/src/lib/tenant.js`:

- `getSlugFromLocation()`: baca subdomain `tokojaya.app.com` → `tokojaya`, atau path `/t/tokojaya/...` → `tokojaya`, atau null.
- `buildTenantUrl(slug, path)` untuk link lintas halaman.

API client (`src/lib/api.js`): kirim header `X-Tenant-Slug` dari store sebagai safety net untuk endpoint publik (login). Endpoint authenticated sudah cukup dari JWT.

Banner status tenant di `components/Layout.jsx`:

- Trial: "Masa percobaan berakhir dalam X hari. Upgrade sekarang." (jika <=3 hari).
- Suspended: "Akun toko ditangguhkan. Sebagian fitur dinonaktifkan."

## Migrasi Database

Urutan langkah di environment dev:

1. Backup `backend/prisma/dev.db` (SQLite) — untuk rollback.
2. Ganti `provider = "postgresql"` di `schema.prisma` dan `DATABASE_URL` di `.env` → Postgres lokal.
3. Karena pindah engine, pendekatan paling aman: re-migrate dari nol.
   - Hapus folder `prisma/migrations/` (dev only).
   - Update schema: tambah model `Tenant` dan `tenantId` di semua model terkait, beserta composite uniques.
   - `npx prisma migrate dev --name multi_tenant_init`.
4. Update `seed.js` untuk membuat:
   - 2 tenant: `demo-toko-a` (name "Toko A"), `demo-toko-b` (name "Toko B").
   - Tiap tenant: 3 user (admin/kasir/gudang), beberapa kategori, beberapa produk.
5. Jalankan seed. Verifikasi login lintas tenant tidak bocor.

Untuk produksi (kalau sudah ada data real):
- Skrip Node terpisah `scripts/migrate-to-multitenant.js` yang:
  - Membuat tenant "legacy".
  - Update semua tabel: `UPDATE <table> SET tenantId = <legacyId>` sebelum constraint non-null diaktifkan.
  - Dua-langkah migrasi Prisma: (a) kolom nullable + backfill, (b) non-null + composite unique.
- Dokumentasikan di `DEPLOY.md`.

## Observability

- Morgan custom format: `:remote-addr :method :url :status :response-time ms tenant=:tenant`. Token `:tenant` diisi dari `req.tenant?.slug`.
- Error handler: tambah `tenantId` dari `req` ke log (console atau pino nanti). Jangan ekspose di response JSON.
- Semua activity log existing tetap jalan; pastikan `logActivity` menambahkan `tenantId` otomatis (dari context).

## Testing

Minimal integration test (vitest/jest + supertest):

1. Signup 2 tenant (A, B).
2. Login sebagai admin A, buat produk "X".
3. Login sebagai admin B, `GET /api/products` → tidak boleh mengandung "X".
4. Login sebagai admin B, `GET /api/products/<idMilikA>` → 404.
5. Login sebagai admin A dengan slug B → 401 generic.
6. Signup dengan slug reserved ("admin") → 409/400.
7. Set tenant B `status=SUSPENDED`, coba POST product → 403. GET products → 200.

Ini tidak menggantikan unit test detail, tapi menjaga guardrail isolasi selalu hijau.

## Rollout Plan

Karena aplikasi belum produksi, kita bebas:

1. Branch `feat/saas-multi-tenant`.
2. Implementasi bertahap sesuai `tasks.md`, PR per task besar.
3. Setelah semua integration test hijau, merge.
4. Update `README.md` dan `DEPLOY.md` dengan instruksi PostgreSQL + subdomain + signup flow.

## Dampak terhadap Performa

- Index `tenantId` di setiap tabel (dan composite index bersama kolom yang sering di-filter seperti `[tenantId, createdAt]` untuk `Transaction`, `StockMovement`, `ActivityLog`).
- Ukuran row bertambah ~4 bytes (Int) per tabel operasional → dapat diabaikan.
- Tidak ada JOIN baru yang signifikan karena isolasi dilakukan via `WHERE`.

## Keamanan Tambahan

- Field `tenantId` dalam body request user **selalu diabaikan** oleh server (tidak ada endpoint yang menerimanya dari user).
- Semua response error generic untuk konten silang-tenant → gunakan 404 bukan 403.
- JWT secret tetap satu global, tapi payload terikat ke `tenantId` sehingga token tenant A tidak valid untuk tenant B (middleware akan menolak karena tenant di JWT tidak cocok dengan slug yang dituju saat berbasis path/subdomain — diverifikasi di `resolveTenant`).

## Pertanyaan Terbuka (boleh dijawab saat implementasi)

- **Q1**: Apakah owner bisa mengganti slug tenant? Default: tidak, untuk Tahap 1 slug immutable.
- **Q2**: Strategi invite user via email — ditangguhkan ke Tahap 2, sekarang admin yang buat manual dengan username+password sementara (sudah existing).
- **Q3**: Super-admin login — pakai endpoint `POST /api/platform/login` terpisah dengan akun yang disimpan di tabel `PlatformAdmin` (belum dibuat di tahap 1). Dijadwalkan di tahap berikutnya.
