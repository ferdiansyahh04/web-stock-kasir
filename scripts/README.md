# VPS Operation Scripts

Script untuk provisioning + maintain VPS Ubuntu yang menjalankan Posiva.
Semua script idempotent dan aman dijalankan berkali-kali.

## Urutan pertama kali (bootstrap VPS baru)

```bash
# 1. Update sistem + install Docker/Compose/UFW/fail2ban/timezone
bash scripts/vps-bootstrap.sh

# 2. Generate .env aplikasi (JWT secret + DB password random)
bash scripts/vps-env-setup.sh
# Hasil: /opt/posiva/.env (mode 600)

# 3. Deploy code pertama kali
bash scripts/vps-redeploy.sh /path/to/project.tar.gz

# 4. Build + start stack
cd /opt/posiva && docker compose build && docker compose up -d

# 5. Bootstrap admin platform pertama (sekali saja)
docker compose exec -e PLATFORM_ADMIN_USERNAME=youruser \
                    -e PLATFORM_ADMIN_NAME="Your Name" \
                    -e PLATFORM_ADMIN_EMAIL=you@example.com \
                    backend node prisma/bootstrap-platform-admin.js
# Catat password random yang ditampilkan — hanya sekali.
```

## Setup Caddy + HTTPS

```bash
# DNS-01 challenge dengan Cloudflare (wildcard cert + Proxied-compatible)
CF_API_TOKEN="cfat_..." bash scripts/vps-caddy-cloudflare-dns.sh

# Tambah security headers (HSTS, CSP, Permissions-Policy, dll)
bash scripts/vps-caddy-security-headers.sh
```

## Backup & restore

```bash
# Setup cron daily backup ke /var/backups/posiva + Cloudflare R2
bash scripts/vps-backup-setup.sh

# Config R2 (pertama kali saja)
R2_ACCESS_KEY_ID=... R2_SECRET_ACCESS_KEY=... \
R2_ENDPOINT=https://<account>.r2.cloudflarestorage.com \
R2_BUCKET=posiva-backup \
bash scripts/vps-r2-setup.sh

# Test restore dari R2 ke DB sementara (tidak sentuh produksi)
bash scripts/vps-restore-test.sh

# Pasang test restore bulanan ke cron
bash scripts/vps-cron-restore-test.sh
```

## Maintenance

```bash
# Re-deploy setelah update code (preserve .env)
bash scripts/vps-redeploy.sh /path/to/new-project.tar.gz

# Rotate JWT + DB password (semua user wajib login ulang)
bash scripts/vps-rotate-secrets.sh
```

## Yang sengaja tidak masuk repo

- Script smoke/debug ad-hoc untuk fitur spesifik — generate on-the-fly di development.
- Credential (`.env`, `rclone.conf`, Caddy token) tersimpan hanya di VPS mode 600, tidak di git.
