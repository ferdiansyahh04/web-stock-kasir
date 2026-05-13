FROM node:20-alpine

# Prisma on alpine butuh openssl + libc6-compat supaya binary engine cocok.
# Sharp butuh vips runtime library untuk image processing.
RUN apk add --no-cache openssl libc6-compat vips

WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev || npm install --omit=dev

COPY prisma ./prisma
COPY src ./src

# Folder upload default; akan di-override volume mount di production.
RUN mkdir -p /app/uploads

RUN npx prisma generate

EXPOSE 4000

# Production startup:
#   1. Apply migrations (idempotent, aman di-rerun)
#   2. Jalankan seed — tapi seed.js sendiri skip kalau SEED_DEMO != "true".
#   3. Start server.
# Untuk inject data demo (hanya dev/testing): jalankan manual
#   docker compose exec -e SEED_DEMO=true backend node prisma/seed.js
CMD ["sh", "-c", "npx prisma migrate deploy && node prisma/seed.js && node src/server.js"]
