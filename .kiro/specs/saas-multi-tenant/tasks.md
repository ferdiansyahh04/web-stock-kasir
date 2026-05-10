# Tasks — SaaS Multi-Tenant

Urutan task disusun agar setiap checkpoint dapat di-build dan dijalankan. Checklist mengikuti kriteria penerimaan di `requirements.md` dan desain di `design.md`.

## 1. Persiapan Infrastruktur DB

- [x] 1.1 Tambah docker service PostgreSQL di `docker-compose.yml` untuk dev lokal (port 5432, volume persisten, healthcheck).
  - _Req: US-7_
- [x] 1.2 Update `backend/.env.example` dengan `DATABASE_URL` Postgres, `TRIAL_DAYS=14`, `RESERVED_SLUGS` (comma separated), `APP_BASE_DOMAIN`.
  - _Req: US-7, US-1_
- [x] 1.3 Ubah `provider` di `backend/prisma/schema.prisma` dari `sqlite` → `postgresql`. Commit terpisah agar mudah rollback.
  - _Req: US-7_

## 2. Skema Multi-Tenant

- [x] 2.1 Tambah model `Tenant` di `schema.prisma` sesuai design (id, slug unique, name, plan, status, trialEndsAt, ownerUserId, contactEmail, contactPhone, timestamps, index status).
  - _Req: US-1, US-5_
- [x] 2.2 Tambah kolom `tenantId Int` + relasi `tenant Tenant` + `@@index([tenantId])` pada model: `User`, `Category`, `Product`, `StockMovement`, `Supplier`, `PurchaseOrder`, `PurchaseOrderItem`, `Transaction`, `TransactionItem`, `ActivityLog`.
  - _Req: US-2, US-6, US-9_
- [x] 2.3 Ganti unique constraint jadi composite:
  - `User`: hapus `username @unique`, tambah `@@unique([tenantId, username])`.
  - `Product`: hapus `sku @unique` dan `barcode @unique`, tambah `@@unique([tenantId, sku])` dan `@@unique([tenantId, barcode])`.
  - `Category`: hapus `name @unique`, tambah `@@unique([tenantId, name])`.
  - `PurchaseOrder`: hapus `code @unique`, tambah `@@unique([tenantId, code])`.
  - `Transaction`: hapus `code @unique`, tambah `@@unique([tenantId, code])`.
  - _Req: US-6_
- [x] 2.4 Tambah composite index pada tabel berat: `Transaction([tenantId, createdAt])`, `StockMovement([tenantId, createdAt])`, `ActivityLog([tenantId, createdAt])`.
  - _Req: Non-Fungsional Performa_
- [x] 2.5 Hapus folder `backend/prisma/migrations` (dev only) dan jalankan `npx prisma migrate dev --name multi_tenant_init`. Verifikasi DB ter-generate.
  - _Req: US-7_
  - Catatan: Docker/PostgreSQL belum tersedia di mesin dev saat eksekusi. Sebagai gantinya:
    - File migrasi SQLite lama sudah dihapus.
    - File migrasi baru `20260509000000_multi_tenant_init/migration.sql` dibangkitkan via `prisma migrate diff --from-empty` dan dicommit. `migration_lock.toml` diset `provider = "postgresql"`.
    - `npx prisma generate` sudah dijalankan, Prisma Client sudah sesuai skema multi-tenant.
    - Saat PostgreSQL tersedia (`docker compose up -d postgres` atau Postgres lokal), jalankan `npx prisma migrate deploy` di `backend/` untuk menerapkan migrasi.

## 3. Tenant Context & Prisma Extension

- [ ] 3.1 Buat `backend/src/lib/tenantContext.js` berisi AsyncLocalStorage dan helper `getTenantId()`.
  - _Req: US-2_
- [ ] 3.2 Refactor `backend/src/lib/prisma.js`:
  - Buat instance base `PrismaClient`.
  - Export `rawPrisma` untuk kasus sistem.
  - Buat `tenantPrisma` via `$extends` yang auto-inject `tenantId` ke `where` dan `data` untuk model yang di-scope.
  - Rewrite `findUnique` pada kolom non-tenant menjadi `findFirst` dengan `where` di-merge.
  - Throw jelas kalau `getTenantId()` null saat memanggil model scoped.
  - Set default export ke `tenantPrisma` agar import lama tetap jalan.
  - _Req: US-2_
- [ ] 3.3 Tulis unit test minimal untuk Prisma extension:
  - `create` tanpa context → error.
  - `create` dengan context A → tersimpan dengan `tenantId=A`.
  - `findMany` dari context A tidak menampilkan data tenant B.
  - _Req: US-2, Testing_

## 4. Middleware Tenant

- [ ] 4.1 Buat `backend/src/middleware/resolveTenant.js`:
  - Jika ada JWT valid: pakai `tenantId`, `tenantSlug` dari payload, muat `Tenant` dari cache/db.
  - Jika public-context endpoint menyediakan slug via body/header/query: resolve ke tenant.
  - Set `req.tenant`, `req.tenantId`, lalu jalankan `tenantContext.run({ tenantId }, next)`.
  - _Req: US-3_
- [ ] 4.2 Buat `backend/src/middleware/enforceTenantStatus.js`:
  - `CANCELLED` → 403 untuk semua kecuali `/api/auth/me` dan `/api/auth/logout`.
  - `SUSPENDED` atau `TRIAL` expired → 403 untuk method write (POST/PUT/PATCH/DELETE).
  - Lainnya → lanjut.
  - _Req: US-5_
- [ ] 4.3 Update `backend/src/middleware/auth.js`:
  - `authenticate` juga set `req.tenantId = payload.tenantId` sebagai safety net.
  - `ensureActiveUser` query dengan `tenantPrisma` (otomatis scoped) dan juga memeriksa user milik tenant aktif.
  - _Req: US-2, US-5_
- [ ] 4.4 Integrasikan middleware di `backend/src/server.js` sesuai chain di design.
  - _Req: US-3_

## 5. Cache Tenant Sederhana

- [ ] 5.1 Buat `backend/src/lib/tenantCache.js` (in-memory Map + TTL 60 detik) dengan API `get(slug)`, `getById(id)`, `invalidate(slugOrId)`.
  - _Req: Non-Fungsional Performa_
- [ ] 5.2 Panggil `invalidate` saat: update status tenant, suspend, reactivate, cancel.
  - _Req: US-5_

## 6. Endpoint Publik: Signup & Tenant Lookup

- [ ] 6.1 Buat `backend/src/routes/public.routes.js`:
  - `POST /api/public/signup` sesuai alur di design, validasi zod, transaction atomik pakai `rawPrisma`, set `trialEndsAt=now+TRIAL_DAYS`, hash password, buat user admin, update `Tenant.ownerUserId`, log `tenant_signup`, keluarkan JWT.
  - `GET /api/public/tenant/:slug` → info minimal `{ name, slug, status }` atau 404.
  - _Req: US-1, US-3_
- [ ] 6.2 Buat util `backend/src/lib/slug.js`: `normalizeSlug`, `isReservedSlug` (baca list dari env).
  - _Req: US-1_
- [ ] 6.3 Rate limit khusus `POST /api/public/signup` (20/jam/IP).
  - _Req: Non-Fungsional_
- [ ] 6.4 Pasang `publicRoutes` di `server.js` sebelum middleware authenticate tapi tetap di belakang `helmet/cors/rate-limit global`.
  - _Req: US-1_

## 7. Login Multi-Tenant

- [ ] 7.1 Update `backend/src/routes/auth.routes.js` endpoint `POST /login`:
  - Zod schema tambah `slug`.
  - Resolve tenant dari slug via `tenantCache.get`. Generic 401 kalau tidak ada / `CANCELLED`.
  - Cari user dengan `rawPrisma.user.findFirst({ where: { tenantId, username } })` (dipaksa raw karena di sini belum ada context).
  - JWT payload tambah `tenantId`, `tenantSlug`.
  - _Req: US-4, US-3_
- [ ] 7.2 Update rate limiter login: composite key `${ip}:${slug}` (fallback `${ip}`).
  - _Req: US-4_
- [ ] 7.3 Update `GET /api/auth/me` → include `tenant: { id, slug, name, status, plan, trialEndsAt }` di response.
  - _Req: US-8_

## 8. Activity Log Tenant-Aware

- [ ] 8.1 Update `backend/src/lib/logger.js` `logActivity(...)`:
  - Baca `tenantId` dari ALS bila tidak dikirim eksplisit.
  - Tolak log tanpa `tenantId` untuk entitas tenant-scoped.
  - _Req: US-9_
- [ ] 8.2 Tambah action baru: `tenant_signup`, `tenant_suspended`, `tenant_reactivated`. Tetap simpan di `ActivityLog` tenant tersebut.
  - _Req: US-9_

## 9. Validasi dan Pembersihan Route Eksisting

- [ ] 9.1 Telusuri semua file di `backend/src/routes/*.routes.js` dan pastikan:
  - Tidak ada pemakaian `rawPrisma` yang tidak disengaja.
  - Tidak ada `findUnique` by `username`/`sku`/`barcode`/`code` sebagai id — ubah ke `findFirst` supaya extension bisa inject `tenantId`.
  - Endpoint yang memfilter `userId` dari query param memastikan user tersebut memang milik tenant yang sama (otomatis lewat extension, tapi cek handler tidak meng-override).
  - _Req: US-2_
- [ ] 9.2 Audit `transaction.routes.js` (transaksi atomic): pastikan `$transaction` interaktif juga berjalan via `tenantPrisma` (extension tetap aktif untuk `tx.<model>`). Verifikasi dengan test integrasi.
  - _Req: US-2_

## 10. Seed dan Data Demo

- [ ] 10.1 Rewrite `backend/prisma/seed.js`:
  - Buat 2 tenant: `demo-toko-a` ("Toko A Komputer"), `demo-toko-b` ("Toko B Minimarket"), keduanya `status=ACTIVE`.
  - Untuk tiap tenant: 3 user (admin/kasir/gudang) dengan password default masing-masing, kategori khas, beberapa produk khas, 1 supplier.
  - Upsert aman agar bisa dijalankan berulang.
  - _Req: US-7_
- [ ] 10.2 Update `README.md` bagian akun default: jelaskan setiap akun milik tenant mana dan cara login pakai "Kode Toko".
  - _Req: US-8_

## 11. Frontend: Auth Store & API

- [ ] 11.1 Update `frontend/src/store/auth.js`:
  - State: `token`, `user`, `tenant`.
  - Method: `login(token, user, tenant)`, `setTenant`, `logout`.
  - Persist semua.
  - _Req: US-8_
- [ ] 11.2 Update `frontend/src/lib/api.js`:
  - Tambah interceptor kirim `X-Tenant-Slug` dari store (untuk dukungan endpoint publik & logging).
  - Pada 403 dengan kode `tenant_suspended`, arahkan ke halaman info suspended.
  - _Req: US-3, US-5_
- [ ] 11.3 Buat `frontend/src/lib/tenant.js` dengan `getSlugFromLocation()` (subdomain + path fallback) dan `buildTenantUrl`.
  - _Req: US-8_

## 12. Frontend: Halaman Signup & Login

- [ ] 12.1 Buat halaman `frontend/src/pages/Signup.jsx`:
  - Form: nama toko, slug (auto-generate, editable), nama owner, username, password, phone (opsional), email (opsional).
  - Validasi inline, submit ke `/api/public/signup`, langsung login + redirect ke `/`.
  - _Req: US-1_
- [ ] 12.2 Update `frontend/src/pages/Login.jsx`:
  - Tambah field "Kode Toko" (slug). Auto-fill dari `getSlugFromLocation()`.
  - Tambah link ke `/signup`.
  - _Req: US-4, US-8_
- [ ] 12.3 Daftarkan route baru di `frontend/src/App.jsx`:
  - `/signup` publik.
  - `/login` publik (sudah ada, update component).
  - Opsional: route `/t/:slug/*` wrapper (untuk fallback path-based). Tahap 1 boleh di-skip jika subdomain sudah cukup.
  - _Req: US-8_

## 13. Frontend: Banner Status & Info Tenant

- [ ] 13.1 Update `frontend/src/components/Layout.jsx`:
  - Tampilkan nama tenant di header.
  - Banner: trial expiring (≤3 hari), suspended, trial expired. Warna peringatan berbeda.
  - _Req: US-5, US-8_
- [ ] 13.2 Halaman `frontend/src/pages/Suspended.jsx`:
  - Tampilkan pesan dan kontak. Ditampilkan saat user dialihkan dari 403 tenant_suspended.
  - _Req: US-5_

## 14. Observability

- [ ] 14.1 Buat morgan custom token `:tenant` (dari `req.tenant?.slug`). Set format log production agar menyertakannya.
  - _Req: US-10_
- [ ] 14.2 Update `middleware/error.js`: log `tenantId` + `userId` untuk setiap error 5xx, jangan kirim di body response.
  - _Req: US-10_

## 15. Testing Isolasi

- [ ] 15.1 Setup test harness (vitest + supertest) di `backend/`:
  - Pre-script: buat DB test, reset, migrasi, seed 2 tenant.
  - _Req: Testing_
- [ ] 15.2 Tulis test sesuai skenario di design (7 skenario minimal). Jalankan via `npm run test`.
  - _Req: US-2, US-4, US-5_

## 16. Dokumentasi

- [ ] 16.1 Update `README.md`:
  - Jelaskan konsep multi-tenant singkat, signup flow, akun demo, format URL (subdomain / fallback path).
  - _Req: US-1, US-8_
- [ ] 16.2 Update `DEPLOY.md`:
  - Wajib PostgreSQL.
  - Wildcard subdomain / setting nginx / konfig Cloudflare singkat.
  - Migrasi data existing (skrip `scripts/migrate-to-multitenant.js`) — opsional di tahap 1 kalau belum ada deployment real.
  - _Req: US-7_
- [ ] 16.3 Tambah bagian "Multi-tenant guardrails" di README backend: cara pakai `tenantPrisma` vs `rawPrisma`.
  - _Req: US-2_

## 17. Review Final

- [ ] 17.1 Jalankan lint + build backend & frontend.
- [ ] 17.2 Jalankan seluruh test. Semua hijau.
- [ ] 17.3 Smoke test manual:
  - Signup 2 toko → login masing-masing → buat produk → konfirmasi tidak saling terlihat.
  - Suspend toko B via `rawPrisma` manual → konfirmasi banner dan blokir write.
- [ ] 17.4 Tagging & changelog.

---

## Catatan untuk Eksekusi

- Setiap task 2.x dan 3.x berisiko mengubah bentuk tabel/perilaku query — jalankan test setelah setiap blok sebelum lanjut ke blok berikutnya.
- Jangan memulai task 11 (frontend) sebelum task 6 dan 7 (endpoint signup & login baru) selesai, supaya frontend punya API untuk dipanggil.
- Pertimbangkan membuka PR terpisah per bagian besar: (DB+Schema), (Prisma extension + middleware), (Public routes + Login), (Frontend), (Tests & Docs).
