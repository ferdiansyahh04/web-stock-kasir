# Panduan Deploy

## 1. Deploy Paling Cepat: Docker di VPS / Laptop

Prasyarat: Docker + Docker Compose terpasang.

```bash
git clone <repo-kamu>
cd web-stock-kasir
cp .env.example .env
# ubah JWT_SECRET dan CORS_ORIGIN di .env
docker compose up -d --build
```

Buka `http://<ip-server>:8080`. Login: `admin / admin123` (segera ganti password).

**Reset ulang database:**
```bash
docker compose down -v
docker compose up -d --build
```

## 2. Deploy Production Dengan Domain + HTTPS (Nginx Proxy Manager / Caddy)

Rekomendasi paling praktis: pakai [Caddy](https://caddyserver.com) di depan docker-compose.

Contoh `Caddyfile`:
```
kasir.domain-saya.com {
    reverse_proxy localhost:8080
}
```

Caddy otomatis urus SSL Let's Encrypt.

## 3. Upgrade ke PostgreSQL (recommended untuk production multi-user)

1. Ubah `backend/prisma/schema.prisma`:
   ```prisma
   datasource db {
     provider = "postgresql"
     url      = env("DATABASE_URL")
   }
   ```
2. Set `DATABASE_URL="postgresql://user:pass@host:5432/dbname"` di `.env`
3. Tambah service postgres ke `docker-compose.yml`:
   ```yaml
   postgres:
     image: postgres:16-alpine
     restart: unless-stopped
     environment:
       POSTGRES_USER: kasir
       POSTGRES_PASSWORD: kasir-pass-aman
       POSTGRES_DB: kasir
     volumes:
       - pg-data:/var/lib/postgresql/data
   ```
4. Jalankan migrasi ulang: `docker compose exec backend npx prisma migrate deploy`

## 4. Deploy ke Railway (Node-friendly, punya free tier)

### Backend
1. New Project → Deploy from GitHub → pilih folder `backend`
2. Tambahkan service PostgreSQL
3. Set env vars: `DATABASE_URL` (dari postgres plugin), `JWT_SECRET`, `CORS_ORIGIN`, `NODE_ENV=production`
4. Build command: `npm install && npx prisma generate && npx prisma migrate deploy`
5. Start command: `node src/server.js`
6. (sekali) Jalankan seed manual via shell Railway: `node prisma/seed.js`

### Frontend
1. New Service → Deploy from GitHub → folder `frontend`
2. Build command: `npm install && npm run build`
3. Set env var `VITE_API_URL=https://backend-url-kamu.railway.app/api`
4. Static output: `dist`

## 5. Deploy ke Render

Mirip Railway:
- Backend: Web Service (Node), free PostgreSQL, env vars sama
- Frontend: Static Site, publish directory `dist`

## 6. Self-host tanpa Docker (VPS Ubuntu)

```bash
# 1. Node 20
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt-get install -y nodejs

# 2. Backend
cd backend
npm install
cp .env.example .env  # edit secret + DATABASE_URL
npx prisma migrate deploy
node prisma/seed.js
# Gunakan PM2 agar tetap hidup:
sudo npm install -g pm2
pm2 start src/server.js --name kasir-api
pm2 save && pm2 startup

# 3. Frontend
cd ../frontend
npm install
echo "VITE_API_URL=https://api.domain-saya.com/api" > .env
npm run build
# Serve dist/ dengan nginx (lihat frontend/nginx.conf sebagai referensi)
```

## Setelah Deploy

- [ ] Ganti JWT_SECRET jadi string acak panjang (>= 32 karakter)
- [ ] Ganti password default admin/kasir/gudang
- [ ] Buat akun admin baru, nonaktifkan akun default `admin`
- [ ] Backup berkala file SQLite (`/data/prod.db`) atau database PostgreSQL
- [ ] Set CORS_ORIGIN ke domain frontend saja (bukan `*`)
- [ ] Pasang HTTPS (Caddy/Nginx + Let's Encrypt)

## Troubleshooting

**"CORS error"** → pastikan `CORS_ORIGIN` di backend persis sama dengan URL frontend (tanpa trailing slash).

**"Token tidak valid"** → `JWT_SECRET` berubah setelah user login; minta user login ulang.

**"Prisma migrate" error di production** → jalankan `npx prisma migrate deploy` (bukan `migrate dev`) di environment production.

**Stok jadi minus** → tidak bisa terjadi karena ada validasi, tapi jika terjadi karena migrasi data, gunakan menu Stok → Input Mutasi tipe ADJUST.
