#!/usr/bin/env bash
# Setup rclone → Cloudflare R2 untuk off-site backup Posiva.
#
# Credential diterima via env vars (di-set sebelum panggil script).
# Kenapa via env: argumen CLI akan terlihat di ps/history.
#
# Variables required:
#   R2_ACCESS_KEY_ID
#   R2_SECRET_ACCESS_KEY
#   R2_ENDPOINT           (https://<account>.r2.cloudflarestorage.com)
#   R2_BUCKET             (default: posiva-backup)

set -euo pipefail

: "${R2_ACCESS_KEY_ID:?R2_ACCESS_KEY_ID harus di-set}"
: "${R2_SECRET_ACCESS_KEY:?R2_SECRET_ACCESS_KEY harus di-set}"
: "${R2_ENDPOINT:?R2_ENDPOINT harus di-set}"
R2_BUCKET="${R2_BUCKET:-posiva-backup}"

# 1. Install rclone
if ! command -v rclone >/dev/null 2>&1; then
  echo "[r2] Installing rclone..."
  apt-get install -y rclone >/dev/null
fi
echo "[r2] rclone version: $(rclone version | head -1)"

# 2. Tulis config rclone untuk R2 (S3-compatible)
RCLONE_DIR=/root/.config/rclone
mkdir -p "$RCLONE_DIR"
chmod 700 "$RCLONE_DIR"

RCLONE_CONF="$RCLONE_DIR/rclone.conf"

# Hati-hati: kalau sudah ada, replace blok [r2] saja, biarkan remote lain.
# Sederhananya: bikin ulang full (karena kita hanya pakai r2).
cat > "$RCLONE_CONF" <<EOF
[r2]
type = s3
provider = Cloudflare
access_key_id = ${R2_ACCESS_KEY_ID}
secret_access_key = ${R2_SECRET_ACCESS_KEY}
endpoint = ${R2_ENDPOINT}
acl = private
# R2 tidak butuh region tapi sdk minta field ini
region = auto
EOF
chmod 600 "$RCLONE_CONF"

# 3. Simpan bucket name supaya script backup tahu
cat > /etc/posiva-backup.env <<EOF
R2_BUCKET=${R2_BUCKET}
EOF
chmod 600 /etc/posiva-backup.env

# 4. Smoke test: list bucket
echo "[r2] Test connect → list bucket '${R2_BUCKET}'..."
if rclone lsd "r2:${R2_BUCKET}/" 2>&1 | head -5; then
  echo "[r2] Bucket accessible ✓"
else
  echo "[r2] ERROR: tidak bisa akses bucket"
  exit 1
fi

# 5. Upload smoke file
TMPFILE=$(mktemp)
echo "posiva r2 smoke test $(date -Iseconds)" > "$TMPFILE"
rclone copy "$TMPFILE" "r2:${R2_BUCKET}/smoke/" --s3-no-check-bucket
rclone ls "r2:${R2_BUCKET}/smoke/"
rclone delete "r2:${R2_BUCKET}/smoke/$(basename "$TMPFILE")"
rclone rmdir "r2:${R2_BUCKET}/smoke" 2>/dev/null || true
rm "$TMPFILE"

echo "[r2] Setup OK."
