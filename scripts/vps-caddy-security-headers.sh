#!/usr/bin/env bash
# Tambah security headers standar ke Caddyfile.
# Headers yang di-set:
#   - Strict-Transport-Security (HSTS 2 tahun + preload + includeSubDomains)
#   - X-Content-Type-Options: nosniff
#   - X-Frame-Options: SAMEORIGIN
#   - Referrer-Policy: strict-origin-when-cross-origin
#   - Permissions-Policy: matikan fitur browser yang tidak dipakai
#   - Content-Security-Policy: ketat tapi aman untuk SPA React
#
# Plus:
#   - Hapus header Server: nginx bocor
#   - Cache static assets lama (JS/CSS immutable), HTML no-cache

set -euo pipefail

say() { printf '\n\033[1;36m==> %s\033[0m\n' "$*"; }

CADDYFILE=/etc/caddy/Caddyfile

say "1. Backup Caddyfile"
cp "$CADDYFILE" "${CADDYFILE}.backup-$(date +%s)"

say "2. Tulis Caddyfile baru dengan security headers"
cat > "$CADDYFILE" <<'CADDY'
{
	email ferdiansyahh670@icloud.com

	# DNS-01 Cloudflare untuk wildcard cert
	acme_dns cloudflare {env.CF_API_TOKEN}
}

# ---------- Snippet: security headers dipakai oleh semua site ----------
(security_headers) {
	header {
		# HSTS: 2 tahun, include subdomain, preload-ready.
		# Aman karena kita sudah force HTTPS via Caddy + Cloudflare.
		Strict-Transport-Security "max-age=63072000; includeSubDomains; preload"

		# Cegah browser nebak MIME type (mitigasi XSS via file upload).
		X-Content-Type-Options "nosniff"

		# Blokir embed di iframe kecuali dari origin sendiri.
		X-Frame-Options "SAMEORIGIN"

		# Kirim referrer hanya ke same-origin untuk cross-origin navigation.
		Referrer-Policy "strict-origin-when-cross-origin"

		# Matikan fitur browser yang tidak dipakai (geolokasi, kamera, mic, dll).
		Permissions-Policy "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()"

		# CSP: ketat tapi cocok untuk SPA kita.
		#   - script-src: 'self' saja. Kalau kelak perlu inline nonce, pakai middleware.
		#   - style-src: 'self' + 'unsafe-inline' karena Tailwind kadang inject style attr.
		#   - img-src: self + data: (icon SVG inline) + https: (optional, untuk foto produk external)
		#   - connect-src: self + Cloudflare challenges (untuk future Turnstile/CAPTCHA)
		#   - font-src: self + data:
		#   - object-src: 'none' (mitigasi legacy plugin attacks)
		#   - base-uri: 'self'
		#   - frame-ancestors: sama dengan X-Frame-Options
		Content-Security-Policy "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; font-src 'self' data:; connect-src 'self' https://challenges.cloudflare.com; object-src 'none'; base-uri 'self'; frame-ancestors 'self'; form-action 'self'"

		# Sembunyikan server info
		-Server
		-X-Powered-By
	}
}

# ---------- Snippet: cache untuk static assets dari Vite ----------
# File di /assets/ sudah punya hash di nama → boleh cache lama.
# HTML / JSON / asset tanpa hash → harus fresh supaya update langsung kelihatan.
(static_cache) {
	@static path /assets/* /favicon.svg
	header @static Cache-Control "public, max-age=31536000, immutable"

	@html path / *.html
	header @html Cache-Control "no-cache"
}

# ---------- Landing + www ----------
posiva.my.id, www.posiva.my.id {
	import security_headers
	import static_cache
	encode zstd gzip
	reverse_proxy 127.0.0.1:8080 {
		header_up Host {host}
		header_up X-Real-IP {remote_host}
	}
}

# ---------- Wildcard tenant subdomain ----------
# Semua subdomain pakai cert wildcard yang sama.
*.posiva.my.id {
	import security_headers
	import static_cache
	encode zstd gzip
	reverse_proxy 127.0.0.1:8080 {
		header_up Host {host}
		header_up X-Real-IP {remote_host}
	}
}
CADDY

say "3. Format Caddyfile"
caddy fmt --overwrite "$CADDYFILE"

say "4. Reload Caddy (tanpa restart, zero downtime)"
# Reload akan load ulang config dengan env dari systemd service (CF_API_TOKEN).
# Kalau config invalid, systemctl reload akan gagal dan meninggalkan caddy versi lama jalan.
systemctl reload caddy
sleep 2
systemctl is-active caddy

# Verifikasi tidak ada error di log
if journalctl -u caddy -n 20 --no-pager --since='30s ago' | grep -iE 'error|failed' ; then
  echo "  ⚠ Ada error di log, cek journalctl"
else
  echo "  ✓ Reload sukses tanpa error"
fi

say "5. Quick test — headers present?"
curl -sI https://posiva.my.id/ | grep -iE '^(strict-transport-security|x-content-type-options|x-frame-options|referrer-policy|permissions-policy|content-security-policy|cache-control|server):' || true

say "Done."
