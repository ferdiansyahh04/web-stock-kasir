# Requirements — Migrasi ke SaaS Multi-Tenant

## Ringkasan

Mengubah aplikasi Web Stok & Kasir dari single-tenant (satu deployment = satu toko) menjadi aplikasi SaaS multi-tenant, di mana banyak toko (tenant) berjalan di satu instance yang sama dengan isolasi data penuh.

Cakupan dokumen ini adalah Tahap 1 dan sebagian Tahap 2 dari roadmap: fondasi multi-tenant, routing, onboarding, dan guardrail isolasi. Billing, subscription otomatis, dan super-admin panel masuk di spec terpisah (lihat "Di luar cakupan").

## Istilah

- **Tenant / Toko / Organization**: satu entitas bisnis pelanggan SaaS. Satu tenant punya pengguna, produk, transaksi, dst., yang terisolasi dari tenant lain.
- **Owner**: user pertama yang dibuat saat signup sebuah tenant. Punya role `admin` di tenant-nya dan dianggap pemilik.
- **Super-admin**: operator platform SaaS (kita sebagai penyedia). Lintas tenant. Bukan role yang ada di `User.role` sekarang.
- **Slug**: identifier unik tenant untuk URL (misal `tokojaya`).

## Persona

- **Owner toko**: daftar sendiri via form signup publik, langsung pakai trial.
- **Karyawan** (kasir/gudang): dibuatkan oleh owner/admin di dalam tenant.
- **Super-admin platform**: melihat daftar tenant, melakukan suspend/unsuspend (Tahap 2+).

## User Stories

### US-1 Signup tenant baru
Sebagai calon pelanggan, saya ingin mendaftarkan toko baru tanpa campur tangan admin platform, agar bisa langsung mencoba aplikasi.

Kriteria Penerimaan:
- Ada endpoint publik `POST /api/public/signup` dan halaman `/signup` di frontend.
- Input: `tenantName`, `slug` (opsional, auto-generate dari nama kalau kosong), `ownerName`, `ownerUsername`, `ownerPassword`, `ownerPhone` (opsional), email owner (opsional tapi direkomendasikan untuk tahap 2).
- Slug divalidasi: lowercase, 3–30 karakter, `[a-z0-9-]`, tidak termasuk daftar reserved (`admin`, `api`, `www`, `app`, `public`, `signup`, `login`, `help`, `status`, `kiro`, dll.).
- Jika slug sudah dipakai → 409 dengan pesan jelas.
- Operasi atomic: tenant + user owner + data bawaan default (kategori contoh opsional) dibuat dalam satu transaksi DB. Kalau gagal di tengah, rollback total.
- Response: token JWT + info user + info tenant, sehingga user langsung login.
- Tenant baru otomatis berstatus `TRIAL` selama N hari (default 14, dari env `TRIAL_DAYS`).

### US-2 Isolasi data per tenant
Sebagai pemilik toko A, saya TIDAK BOLEH bisa melihat, membuat, mengubah, atau menghapus data milik toko B dalam keadaan apa pun.

Kriteria Penerimaan:
- Semua entitas operasional (`User`, `Product`, `Category`, `Supplier`, `PurchaseOrder`, `PurchaseOrderItem`, `Transaction`, `TransactionItem`, `StockMovement`, `ActivityLog`) punya `tenantId` non-null.
- Semua query baca dan tulis otomatis di-scope ke `tenantId` dari request (tidak mengandalkan developer mengingat filter manual).
- Test isolasi: buat 2 tenant dengan data masing-masing, login sebagai tenant A, semua endpoint list hanya mengembalikan data A. Akses langsung ke id resource milik B → 404 (bukan 403, agar tidak leak keberadaan resource).
- Login gagal (`401`) kalau username ada tapi di tenant lain (tidak boleh leak bahwa username itu ada di tenant lain).

### US-3 Resolusi tenant dari request
Sebagai sistem, saya harus tahu tenant mana yang sedang diakses dari setiap request.

Kriteria Penerimaan:
- Setelah login, JWT berisi `tenantId` dan `tenantSlug`.
- Middleware `resolveTenant` menetapkan `req.tenantId` dari JWT untuk semua endpoint yang butuh autentikasi.
- Untuk endpoint publik yang butuh konteks tenant (misal login), tenant ditentukan dari body (`slug` field), query (`?tenant=slug`), atau header (`X-Tenant-Slug`). Urutan prioritas: body > header > query.
- Tenant tidak ditemukan atau tidak aktif → 404 / 403 dengan pesan jelas, tanpa proses auth.

### US-4 Login multi-tenant
Sebagai user toko, saya login dengan kombinasi tenant + username + password.

Kriteria Penerimaan:
- Endpoint `POST /api/auth/login` menerima `slug`, `username`, `password` (slug dapat diisi otomatis di frontend dari subdomain / path / input manual).
- Username unik per tenant (composite unique `@@unique([tenantId, username])`), bukan global.
- Gagal login: pesan generic "Username atau password salah" — tidak membedakan tenant tidak ada vs user tidak ada vs password salah.
- Rate limit login per IP + per slug (bukan hanya per IP global), agar tenant besar tidak mem-blok tenant lain.

### US-5 Status tenant dan gating
Sebagai platform, saya harus bisa menghentikan akses tenant yang trial-nya habis atau tidak membayar.

Kriteria Penerimaan:
- `Tenant.status` memiliki nilai: `TRIAL`, `ACTIVE`, `SUSPENDED`, `CANCELLED`.
- Middleware `enforceTenantStatus` memblokir semua endpoint non-auth (termasuk tulis) kalau status `SUSPENDED` atau `CANCELLED`.
- Jika `TRIAL` dan `trialEndsAt` terlewat, otomatis diperlakukan seperti `SUSPENDED` (write-lock, read masih boleh untuk ekspor). Detail endpoint mana yang read-only vs blokir total didefinisikan di design.
- Frontend menampilkan banner peringatan 3 hari sebelum trial berakhir dan banner blokir ketika suspended.

### US-6 Unique constraint ulang
Sebagai sistem, saya harus menjaga unique constraint tetap benar di konteks multi-tenant.

Kriteria Penerimaan:
- `User.username` unik per tenant, bukan global.
- `Product.sku` unik per tenant.
- `Product.barcode` unik per tenant (nullable tetap boleh).
- `Category.name` unik per tenant.
- `PurchaseOrder.code` dan `Transaction.code` unik per tenant.
- `Tenant.slug` global unik.

### US-7 Migrasi database
Sebagai developer, saya harus bisa migrasi database dengan aman dari skema single-tenant ke multi-tenant, termasuk data seed/demo yang sudah ada.

Kriteria Penerimaan:
- Provider Prisma diubah dari `sqlite` ke `postgresql` (SQLite tidak cocok produksi multi-tenant).
- Skrip migrasi (SQL atau Node) yang: (1) membuat tabel `Tenant`, (2) membuat 1 tenant "default" untuk semua data eksisting, (3) menambah `tenantId` di semua tabel dengan nilai = id tenant default, (4) mengubah constraint menjadi composite, (5) menjadi non-null.
- Seed diupdate untuk membuat 2 tenant demo dengan data masing-masing (mis. `demo-toko-a` dan `demo-toko-b`) agar isolasi kelihatan saat dev.
- Rollback plan didokumentasikan.

### US-8 Frontend tenant-aware
Sebagai user, UI frontend harus mencerminkan tenant yang sedang aktif.

Kriteria Penerimaan:
- Auth store menyimpan `tenant` (id, slug, name, status, trialEndsAt) bersama `token` dan `user`.
- Header aplikasi menampilkan nama tenant.
- Halaman login punya field "Kode Toko" (slug), otomatis terisi kalau diakses via subdomain atau path `/:slug/login`.
- Halaman signup tenant baru tersedia di `/signup`.
- Banner status tenant (trial countdown, suspended notice) terlihat di semua halaman yang sudah login.

### US-9 Activity log per tenant
Activity log sudah ada, dan harus lanjut berfungsi per tenant.

Kriteria Penerimaan:
- Semua entry `ActivityLog` punya `tenantId`.
- Endpoint `/api/activities` hanya mengembalikan log tenant yang login.
- Log mencatat juga event tenant-level baru: `tenant_signup`, `tenant_suspended`, `tenant_reactivated`.

### US-10 Observability & keamanan
Sebagai operator, saya butuh trail yang cukup untuk debugging dan keamanan.

Kriteria Penerimaan:
- Log HTTP (morgan) menyertakan `tenantSlug` ketika tersedia.
- Error handler menyertakan `tenantId` di log (tidak di response ke client).
- Rate limit login per slug + per IP seperti US-4.
- Test otomatis (minimal integration test) untuk: signup, login, isolasi list products antar 2 tenant, akses cross-tenant by id → 404.

## Persyaratan Non-Fungsional

- **Zero downtime migration tidak wajib** untuk tahap 1 (masih pre-produksi), tapi langkah migrasi harus reversible di environment dev.
- **Performa**: filter `tenantId` harus didukung index. Query list tidak boleh lebih lambat >10% dibanding single-tenant dengan dataset <100k rows per tenant.
- **Keamanan**: `tenantId` hanya berasal dari JWT (autentikasi terpercaya) atau dari resolver publik yang sudah divalidasi. TIDAK boleh dikirim dari body/query pada endpoint authenticated.
- **Dev experience**: developer tidak boleh diminta menulis `where: { tenantId }` manual di setiap query. Harus ada mekanisme otomatis (Prisma client extension) sehingga lupa = tetap aman.

## Di Luar Cakupan (Tahap Berikutnya)

- Integrasi payment gateway (Midtrans/Xendit/Stripe) dan billing otomatis.
- Super-admin panel (CRUD tenant, impersonasi, metrik lintas tenant).
- Batasan per plan (max produk, max user, max transaksi/bulan) — model-nya diletakkan tapi enforcement lengkap nanti.
- Custom domain per tenant.
- Invite via email + verifikasi email owner.
- Export / backup data per tenant on-demand.
- Multi-region, multi-currency.

## Asumsi

- Stack tetap Node.js/Express + Prisma + React. Tidak pindah framework.
- Pola multi-tenant yang dipakai: **shared database, shared schema, `tenantId` di tiap row** (paling cocok untuk banyak tenant kecil/menengah seperti toko).
- Deployment target: 1 database PostgreSQL, 1 backend, 1 frontend (bisa di belakang CDN). Subdomain wildcard atau path-based, keduanya didukung.
- User yang tidak menyertakan slug saat login dianggap user platform (tidak ada untuk tahap 1) — jadi slug selalu wajib.

## Risiko

- **Data leak lintas tenant** karena lupa filter — dimitigasi dengan Prisma client extension wajib dan test isolasi.
- **Migrasi SQLite → PostgreSQL** bisa hilang data jika tidak hati-hati — dimitigasi dengan backup sebelum migrasi dan skrip bertahap.
- **Unique constraint** yang berubah bisa konflik dengan data existing (mis. 2 tenant punya produk SKU "AKS-001") — di tahap 1, data eksisting semua masuk tenant default jadi aman; konflik baru muncul saat tenant kedua dibuat dan memang itu yang kita inginkan.
