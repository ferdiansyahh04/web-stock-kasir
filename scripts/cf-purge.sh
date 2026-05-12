#!/usr/bin/env bash
# Purge Cloudflare cache untuk file yang disebutkan.
# Dipanggil: bash cf-purge.sh https://posiva.my.id/logo.png https://posiva.my.id/favicon.svg
set -euo pipefail

TOKEN=$(grep -oP 'CF_API_TOKEN=\K.*' /etc/caddy/.secrets/cloudflare-token.env)
[ -z "$TOKEN" ] && { echo "CF_API_TOKEN tidak ditemukan"; exit 1; }

ZONE=$(curl -s -H "Authorization: Bearer $TOKEN" \
  'https://api.cloudflare.com/client/v4/zones?name=posiva.my.id' \
  | python3 -c 'import sys,json; d=json.load(sys.stdin); print(d["result"][0]["id"])')

# Build JSON array dari argv
FILES_JSON=$(printf '%s\n' "$@" | python3 -c 'import sys,json; print(json.dumps({"files":[l.strip() for l in sys.stdin if l.strip()]}))')

echo "Zone: $ZONE"
echo "Payload: $FILES_JSON"

curl -s -X POST \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  --data "$FILES_JSON" \
  "https://api.cloudflare.com/client/v4/zones/$ZONE/purge_cache"
echo
