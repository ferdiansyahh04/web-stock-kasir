#!/usr/bin/env bash
set -euo pipefail

cd /opt/posiva

JWT=$(openssl rand -base64 48 | tr -d '/+=' | cut -c1-48)
DBPASS=$(openssl rand -base64 24 | tr -d '/+=' | cut -c1-24)

cat > /opt/posiva/.env <<EOF
# POSIVA SaaS - Production .env (generated $(date -Iseconds))

# --- JWT ---
JWT_SECRET=${JWT}

# --- CORS --- (landing + all tenant subdomains auto-trusted via backend)
CORS_ORIGIN=https://posiva.my.id

# --- PostgreSQL ---
POSTGRES_USER=posiva
POSTGRES_PASSWORD=${DBPASS}
POSTGRES_DB=posiva

# --- SaaS Multi-Tenant ---
TRIAL_DAYS=14
RESERVED_SLUGS=admin,api,www,app,public,signup,login,help,status,kiro,platform,support,billing,mail,auth,docs
APP_BASE_DOMAIN=posiva.my.id

# --- Billing / Payment Gateway ---
PAYMENT_PROVIDER=xendit
XENDIT_SECRET_KEY=
XENDIT_WEBHOOK_TOKEN=
PUBLIC_APP_URL=https://posiva.my.id
EOF

chmod 600 /opt/posiva/.env
echo "=== .env generated ==="
grep -E '^(JWT_SECRET|POSTGRES_PASSWORD)=' /opt/posiva/.env | sed 's/=\(.\{6\}\).*/=\1…(redacted)/'
echo "--- other keys ---"
grep -vE '^(JWT_SECRET|POSTGRES_PASSWORD|#|$)' /opt/posiva/.env
