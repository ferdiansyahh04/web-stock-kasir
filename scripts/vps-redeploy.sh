#!/usr/bin/env bash
# Re-deploy project ke /opt/posiva, preserve .env.
set -euo pipefail

TARBALL="${1:-/tmp/project.tar.gz}"
TARGET=/opt/posiva

test -f "$TARBALL" || { echo "Tarball $TARBALL tidak ada"; exit 1; }

# Backup .env
ENV_BACKUP=$(mktemp)
if [ -f "$TARGET/.env" ]; then
  cp "$TARGET/.env" "$ENV_BACKUP"
  echo "[redeploy] .env dibackup ke $ENV_BACKUP"
fi

# Extract ke /tmp dulu, lalu pindahkan
TMPDIR=$(mktemp -d)
tar -xzf "$TARBALL" -C "$TMPDIR"
# struktur: $TMPDIR/web-stock-kasir/...
SRC=$(ls -d "$TMPDIR"/*/ | head -1)

# Hapus target dan copy ulang
rm -rf "$TARGET"
mv "$SRC" "$TARGET"
rmdir "$TMPDIR" 2>/dev/null || true

# Restore .env
if [ -s "$ENV_BACKUP" ]; then
  cp "$ENV_BACKUP" "$TARGET/.env"
  chmod 600 "$TARGET/.env"
  echo "[redeploy] .env dipulihkan"
fi
rm -f "$ENV_BACKUP" "$TARBALL"

echo "[redeploy] Isi /opt/posiva:"
ls -la "$TARGET"
echo "[redeploy] backend/src/lib/:"
ls "$TARGET/backend/src/lib/"
echo "[redeploy] frontend/src/pages/:"
ls "$TARGET/frontend/src/pages/"

echo
echo "[redeploy] SELANJUTNYA (manual):"
echo "  cd /opt/posiva && docker compose build && docker compose up -d"
echo "  Jangan skip 'build' — frontend static asset perlu di-rebuild biar perubahan UI masuk."
