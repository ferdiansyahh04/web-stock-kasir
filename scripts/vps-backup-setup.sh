#!/usr/bin/env bash
# Setup backup Postgres harian:
#   1. pg_dump → /var/backups/posiva/ (retensi 14 hari)
#   2. Upload ke Cloudflare R2 (retensi 60 hari)
#   3. Verifikasi integritas (gzip + size) sebelum nyatakan sukses
#   4. Log ke /var/log/posiva-backup.log (exit code non-zero kalau gagal)
#
# Restore dari lokal:
#   gunzip -c /var/backups/posiva/posiva-YYYYMMDD-HHMM.sql.gz | \
#     docker compose -f /opt/posiva/docker-compose.yml exec -T postgres psql -U posiva -d posiva
#
# Restore dari R2:
#   rclone copy r2:posiva-backup/daily/posiva-YYYYMMDD-HHMM.sql.gz /tmp/
#   gunzip -c /tmp/posiva-YYYYMMDD-HHMM.sql.gz | ...

set -euo pipefail

BACKUP_DIR=/var/backups/posiva
SCRIPT_PATH=/usr/local/bin/posiva-backup.sh
LOG_PATH=/var/log/posiva-backup.log
LOCAL_RETENTION=14
R2_RETENTION=60

mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"

# Backup script utama
cat > "$SCRIPT_PATH" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail

BACKUP_DIR=/var/backups/posiva
LOCAL_RETENTION=14
R2_RETENTION=60
MIN_SIZE_BYTES=500   # proteksi terhadap dump kosong/kepotong

log()  { echo "[$(date -Iseconds)] $*"; }
fail() { log "ERROR: $*"; exit 1; }

# Ambil kredensial + bucket
if [ ! -f /opt/posiva/.env ]; then fail "/opt/posiva/.env tidak ada"; fi
set -a
# shellcheck disable=SC1091
. /opt/posiva/.env
set +a

R2_BUCKET=""
if [ -f /etc/posiva-backup.env ]; then
  # shellcheck disable=SC1091
  . /etc/posiva-backup.env
fi

cd /opt/posiva

TS=$(date +%Y%m%d-%H%M)
FILE="${BACKUP_DIR}/posiva-${TS}.sql.gz"

# --- 1. pg_dump ---
log "start dump → ${FILE}"
docker compose exec -T postgres pg_dump \
  -U "${POSTGRES_USER}" \
  -d "${POSTGRES_DB}" \
  --clean --if-exists --no-owner --no-privileges \
  2>/dev/null \
  | gzip -9 > "${FILE}"
chmod 600 "${FILE}"

# --- 2. Integrity checks ---
SIZE=$(stat -c %s "${FILE}")
[ "${SIZE}" -ge "${MIN_SIZE_BYTES}" ] \
  || fail "backup terlalu kecil: ${SIZE} bytes (min ${MIN_SIZE_BYTES})"

gzip -t "${FILE}" \
  || fail "gzip test gagal pada ${FILE}"

gunzip -c "${FILE}" | head -100 | grep -q 'PostgreSQL database dump' \
  || fail "header pg_dump tidak ditemukan (file corrupt)"

log "dump ok: $(du -h "${FILE}" | cut -f1)"

# --- 3. Upload ke R2 ---
if [ -n "${R2_BUCKET}" ] && command -v rclone >/dev/null 2>&1; then
  log "upload → r2:${R2_BUCKET}/daily/"
  rclone copy "${FILE}" "r2:${R2_BUCKET}/daily/" \
    --s3-no-check-bucket \
    --retries 3 --low-level-retries 5 \
    --stats 0 2>&1 | sed 's/^/[rclone] /'

  # Verifikasi file benar ada di remote
  REMOTE_SIZE=$(rclone size --json "r2:${R2_BUCKET}/daily/$(basename "${FILE}")" 2>/dev/null | grep -oE '"bytes":[0-9]+' | cut -d: -f2 || true)
  [ "${REMOTE_SIZE:-0}" = "${SIZE}" ] \
    || fail "size R2 (${REMOTE_SIZE:-0}) != lokal (${SIZE})"
  log "upload ok (R2 size match)"

  # Rotate R2: hapus file > R2_RETENTION hari
  rclone delete --min-age "${R2_RETENTION}d" "r2:${R2_BUCKET}/daily/" 2>&1 | sed 's/^/[rclone-rotate] /' || true
else
  log "skip R2 (R2_BUCKET belum di-set atau rclone belum ada)"
fi

# --- 4. Rotate lokal ---
find "${BACKUP_DIR}" -type f -name 'posiva-*.sql.gz' -mtime "+${LOCAL_RETENTION}" -delete

LOCAL_COUNT=$(ls -1 "${BACKUP_DIR}"/posiva-*.sql.gz 2>/dev/null | wc -l)
log "backup complete: lokal ${LOCAL_COUNT} file, R2 retensi ${R2_RETENTION}h"
EOF

chmod +x "$SCRIPT_PATH"

# Log file
touch "$LOG_PATH"
chmod 640 "$LOG_PATH"

# Cron 02:00 WIB
CRON_LINE="0 2 * * * ${SCRIPT_PATH} >> ${LOG_PATH} 2>&1"
CRON_TMP=$(mktemp)
(crontab -l 2>/dev/null | grep -v 'posiva-backup\.sh' || true; echo "$CRON_LINE") > "$CRON_TMP"
crontab "$CRON_TMP"
rm "$CRON_TMP"

echo "== Cron =="
crontab -l | grep -E 'posiva-backup' || echo '(tidak ada)'

echo
echo "== Test run sekarang =="
"$SCRIPT_PATH" >> "$LOG_PATH" 2>&1 || {
  echo "Backup test GAGAL — cek $LOG_PATH"
  tail -20 "$LOG_PATH"
  exit 1
}
echo "Test OK."
tail -15 "$LOG_PATH"

echo
echo "== Isi $BACKUP_DIR =="
ls -lh "$BACKUP_DIR"

if command -v rclone >/dev/null 2>&1 && [ -f /etc/posiva-backup.env ]; then
  # shellcheck disable=SC1091
  . /etc/posiva-backup.env
  echo
  echo "== Isi R2 (r2:${R2_BUCKET}/daily/) =="
  rclone ls "r2:${R2_BUCKET}/daily/" 2>&1 || true
fi
