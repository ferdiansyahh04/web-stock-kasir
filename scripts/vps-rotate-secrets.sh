#!/usr/bin/env bash
# Rotate JWT + DB password karena value sebelumnya bocor di log.
# Alur:
#   1. Generate JWT_SECRET + POSTGRES_PASSWORD baru
#   2. Update .env di VPS (+ chmod 600)
#   3. Update password user postgres di DB via ALTER USER
#   4. Restart backend (agar pakai JWT_SECRET baru) — semua session JWT lama jadi invalid
#   5. Restart postgres (agar pakai password baru dari env — tapi actually postgres baca password saat init;
#      ALTER USER cukup untuk session baru, env var di POSTGRES_PASSWORD hanya berpengaruh saat init)
#
# EFEK SAMPING:
#   - Semua user yang sedang login akan terkick (harus login ulang)
#   - Downtime ~5 detik saat backend restart

set -euo pipefail

cd /opt/posiva

ENV_FILE=/opt/posiva/.env

NEW_JWT=$(openssl rand -base64 48 | tr -d '/+=' | cut -c1-48)
NEW_DBPASS=$(openssl rand -base64 24 | tr -d '/+=' | cut -c1-24)

# Ambil user/db lama dari .env
POSTGRES_USER=$(grep '^POSTGRES_USER=' "$ENV_FILE" | cut -d= -f2)
POSTGRES_DB=$(grep '^POSTGRES_DB=' "$ENV_FILE" | cut -d= -f2)

echo "[rotate] Update password postgres user '${POSTGRES_USER}' di database..."
# Escape ' di password (meski kita sudah filter)
ESCAPED=$(printf "%s" "$NEW_DBPASS" | sed "s/'/''/g")
docker compose exec -T postgres psql -U "${POSTGRES_USER}" -d "${POSTGRES_DB}" \
  -c "ALTER USER \"${POSTGRES_USER}\" WITH PASSWORD '${ESCAPED}';" >/dev/null

echo "[rotate] Update .env dengan secret baru..."
# Atomic replace
TMP=$(mktemp)
while IFS= read -r line; do
  case "$line" in
    JWT_SECRET=*)        echo "JWT_SECRET=${NEW_JWT}" ;;
    POSTGRES_PASSWORD=*) echo "POSTGRES_PASSWORD=${NEW_DBPASS}" ;;
    *)                   echo "$line" ;;
  esac
done < "$ENV_FILE" > "$TMP"
mv "$TMP" "$ENV_FILE"
chmod 600 "$ENV_FILE"

echo "[rotate] Restart backend..."
docker compose up -d backend
sleep 5

# Health check
if curl -sf http://127.0.0.1:8080/api/health >/dev/null; then
  echo "[rotate] OK — backend healthy dengan secret baru"
else
  echo "[rotate] ERROR — backend tidak healthy. Cek: docker compose logs backend"
  exit 1
fi

echo "[rotate] Rotate selesai. Semua user harus login ulang."
echo "[rotate] Verifikasi .env (value redacted):"
sed -E 's/^(JWT_SECRET|POSTGRES_PASSWORD)=(.{6}).*/\1=\2…(redacted)/' "$ENV_FILE" | grep -vE '^(#|$)'
