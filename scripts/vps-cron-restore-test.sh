#!/usr/bin/env bash
# Pasang cron bulanan untuk test restore otomatis (1st of month, 03:00 WIB).
set -euo pipefail

LINE="0 3 1 * * /usr/local/bin/posiva-restore-test.sh >> /var/log/posiva-restore-test.log 2>&1"
TMP=$(mktemp)

(crontab -l 2>/dev/null | grep -v 'posiva-restore-test\.sh' || true) > "$TMP"
echo "$LINE" >> "$TMP"
crontab "$TMP"
rm "$TMP"

touch /var/log/posiva-restore-test.log
chmod 640 /var/log/posiva-restore-test.log

echo "== Crontab posiva =="
crontab -l | grep posiva
