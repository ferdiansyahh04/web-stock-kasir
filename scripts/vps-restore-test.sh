#!/usr/bin/env bash
# Uji restore backup dari R2 ke database temporary di container postgres.
# Tidak menyentuh DB produksi. Aman dijalankan kapan saja.
#
# Alur:
#   1. Ambil backup terbaru dari R2
#   2. Buat DB sementara 'posiva_restore_test' di container postgres
#   3. Restore dump ke DB sementara
#   4. Hitung jumlah tenant, user, produk, transaksi di DB sementara
#   5. Drop DB sementara

set -euo pipefail

cd /opt/posiva
set -a
# shellcheck disable=SC1091
. /opt/posiva/.env
set +a
# shellcheck disable=SC1091
. /etc/posiva-backup.env

TMPDIR=$(mktemp -d)
trap 'rm -rf "$TMPDIR"' EXIT

echo "== 1. Ambil backup terbaru dari R2 =="
LATEST=$(rclone ls "r2:${R2_BUCKET}/daily/" | sort -k2 | tail -1 | awk '{print $2}')
[ -n "$LATEST" ] || { echo "Tidak ada backup di R2"; exit 1; }
echo "Latest: $LATEST"
rclone copy "r2:${R2_BUCKET}/daily/${LATEST}" "$TMPDIR/"

echo
echo "== 2. Verifikasi file =="
gzip -t "$TMPDIR/$LATEST" && echo "gzip OK"

echo
echo "== 3. Buat DB sementara =="
docker compose exec -T postgres psql -U "${POSTGRES_USER}" -d postgres <<SQL
DROP DATABASE IF EXISTS posiva_restore_test;
CREATE DATABASE posiva_restore_test;
SQL

echo
echo "== 4. Restore ke DB sementara =="
gunzip -c "$TMPDIR/$LATEST" | docker compose exec -T postgres psql -U "${POSTGRES_USER}" -d posiva_restore_test -v ON_ERROR_STOP=1 >/dev/null

echo
echo "== 5. Verifikasi isi DB sementara =="
docker compose exec -T postgres psql -U "${POSTGRES_USER}" -d posiva_restore_test <<'SQL'
SELECT 'tenants'      AS entity, COUNT(*) AS cnt FROM "Tenant"
UNION ALL SELECT 'users',       COUNT(*) FROM "User"
UNION ALL SELECT 'products',    COUNT(*) FROM "Product"
UNION ALL SELECT 'categories',  COUNT(*) FROM "Category"
UNION ALL SELECT 'transactions',COUNT(*) FROM "Transaction";

SELECT slug, name, status FROM "Tenant";
SQL

echo
echo "== 6. Bandingkan dengan DB produksi =="
echo "Produksi:"
docker compose exec -T postgres psql -U "${POSTGRES_USER}" -d "${POSTGRES_DB}" -c 'SELECT COUNT(*) AS tenant_count FROM "Tenant";'
echo "Restore:"
docker compose exec -T postgres psql -U "${POSTGRES_USER}" -d posiva_restore_test -c 'SELECT COUNT(*) AS tenant_count FROM "Tenant";'

echo
echo "== 7. Drop DB sementara =="
docker compose exec -T postgres psql -U "${POSTGRES_USER}" -d postgres -c 'DROP DATABASE posiva_restore_test;'

echo
echo "== RESTORE TEST BERHASIL =="
