FROM node:20-alpine

WORKDIR /app

# Install deps
COPY package*.json ./
RUN npm ci --omit=dev || npm install --omit=dev

# Copy source
COPY prisma ./prisma
COPY src ./src

# Generate Prisma Client
RUN npx prisma generate

EXPOSE 4000

# Migrate lalu start
CMD ["sh", "-c", "npx prisma migrate deploy && node prisma/seed.js || true && node src/server.js"]
