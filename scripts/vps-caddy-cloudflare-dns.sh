#!/usr/bin/env bash
# Upgrade Caddy ke versi dengan plugin Cloudflare DNS, aktifkan DNS-01 challenge
# supaya:
#   1. Bisa issue WILDCARD cert (*.posiva.my.id) - 1 cert untuk semua tenant
#   2. Kompatibel dengan Cloudflare Proxied (orange cloud)
#   3. Tidak bergantung on-demand TLS yang butuh port 80/443 diekspos langsung
#
# Token diterima via env CF_API_TOKEN supaya tidak ter-log.

set -euo pipefail

: "${CF_API_TOKEN:?CF_API_TOKEN harus di-set}"

say() { printf '\n\033[1;36m==> %s\033[0m\n' "$*"; }

say "1. Backup Caddy binary existing"
CADDY_BIN=$(command -v caddy)
cp "$CADDY_BIN" "${CADDY_BIN}.backup-$(date +%s)"
echo "   Backup: ${CADDY_BIN}.backup-..."

say "2. Stop Caddy sementara"
systemctl stop caddy

say "3. Download Caddy with Cloudflare DNS plugin"
# URL API Caddy untuk download custom build dengan plugin tertentu
DOWNLOAD_URL='https://caddyserver.com/api/download?os=linux&arch=amd64&p=github.com%2Fcaddy-dns%2Fcloudflare'
curl -sL "$DOWNLOAD_URL" -o /tmp/caddy-new
chmod +x /tmp/caddy-new

say "4. Verify plugin cloudflare ter-include"
if /tmp/caddy-new list-modules 2>/dev/null | grep -q 'dns.providers.cloudflare'; then
  echo "   ✓ Plugin dns.providers.cloudflare terdeteksi"
else
  echo "   ✗ Plugin TIDAK ditemukan, abort"
  exit 1
fi

say "5. Replace binary"
mv /tmp/caddy-new "$CADDY_BIN"

say "6. Simpan Cloudflare API token di file mode 600"
TOKEN_FILE=/etc/caddy/.secrets/cloudflare-token.env
mkdir -p "$(dirname "$TOKEN_FILE")"
chmod 700 "$(dirname "$TOKEN_FILE")"
cat > "$TOKEN_FILE" <<EOF
CF_API_TOKEN=${CF_API_TOKEN}
EOF
chmod 600 "$TOKEN_FILE"

say "7. Systemd drop-in supaya Caddy baca env token"
mkdir -p /etc/systemd/system/caddy.service.d
cat > /etc/systemd/system/caddy.service.d/cloudflare-token.conf <<EOF
[Service]
EnvironmentFile=${TOKEN_FILE}
EOF
systemctl daemon-reload

say "8. Update Caddyfile"
# Backup lama
cp /etc/caddy/Caddyfile "/etc/caddy/Caddyfile.backup-$(date +%s)"

cat > /etc/caddy/Caddyfile <<'CADDY'
{
	email ferdiansyahh670@icloud.com

	# Default semua site pakai Cloudflare DNS-01 challenge
	# Token dibaca dari env CF_API_TOKEN (lihat systemd drop-in)
	acme_dns cloudflare {env.CF_API_TOKEN}
}

# Landing + www
posiva.my.id, www.posiva.my.id {
	encode zstd gzip
	reverse_proxy 127.0.0.1:8080 {
		header_up Host {host}
		header_up X-Real-IP {remote_host}
	}
}

# Wildcard tenant subdomain.
# Dengan DNS-01, Caddy issue SATU cert wildcard *.posiva.my.id yang cover semua
# subdomain tenant baru tanpa butuh issuance per-host.
*.posiva.my.id {
	encode zstd gzip
	reverse_proxy 127.0.0.1:8080 {
		header_up Host {host}
		header_up X-Real-IP {remote_host}
	}
}
CADDY

say "9. Validate Caddyfile"
caddy validate --config /etc/caddy/Caddyfile

say "10. Start Caddy lagi"
systemctl start caddy
sleep 3

say "11. Status"
systemctl is-active caddy && echo "  active ✓"
journalctl -u caddy -n 10 --no-pager --since='30s ago' | grep -Ei '(obtain|lock|cloudflare|error|warn)' | head -20 || true

say "Selesai. Caddy akan issue wildcard cert *.posiva.my.id di background."
say "Monitor: journalctl -u caddy -f"
