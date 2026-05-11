-- =========================
-- Billing: Plan / Subscription / Invoice
-- =========================
-- Tabel untuk langganan PRO (Xendit / Midtrans). Provider-agnostic:
-- kolom `provider`, `externalRef`, `checkoutUrl` generic. Kolom legacy
-- Midtrans (`snapToken`, `snapRedirectUrl`) tetap dibiarkan supaya
-- schema backward-compatible kalau nanti Midtrans ikut diaktifkan.

-- Plan
CREATE TABLE "Plan" (
    "code"         TEXT PRIMARY KEY,
    "name"         TEXT NOT NULL,
    "price"        INTEGER NOT NULL,
    "durationDays" INTEGER NOT NULL,
    "description"  TEXT,
    "isActive"     BOOLEAN NOT NULL DEFAULT true,
    "createdAt"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"    TIMESTAMP(3) NOT NULL
);

-- Subscription (1 row per tenant, @@unique tenantId)
CREATE TABLE "Subscription" (
    "id"        SERIAL PRIMARY KEY,
    "tenantId"  INTEGER NOT NULL,
    "planCode"  TEXT NOT NULL,
    "startsAt"  TIMESTAMP(3) NOT NULL,
    "endsAt"    TIMESTAMP(3) NOT NULL,
    "isActive"  BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Subscription_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Subscription_planCode_fkey" FOREIGN KEY ("planCode") REFERENCES "Plan"("code") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "Subscription_tenantId_key" ON "Subscription"("tenantId");
CREATE INDEX "Subscription_tenantId_idx"       ON "Subscription"("tenantId");
CREATE INDEX "Subscription_endsAt_idx"         ON "Subscription"("endsAt");

-- Invoice
CREATE TABLE "Invoice" (
    "id"              SERIAL PRIMARY KEY,
    "tenantId"        INTEGER NOT NULL,
    "planCode"        TEXT NOT NULL,
    "amount"          INTEGER NOT NULL,
    "status"          TEXT NOT NULL,
    "orderId"         TEXT NOT NULL,

    -- Provider-agnostic
    "provider"        TEXT,
    "externalRef"     TEXT,
    "checkoutUrl"     TEXT,

    -- Legacy Midtrans
    "snapToken"       TEXT,
    "snapRedirectUrl" TEXT,

    "paymentType"     TEXT,
    "rawResponse"     JSONB,
    "paidAt"          TIMESTAMP(3),
    "expiresAt"       TIMESTAMP(3),
    "createdByUserId" INTEGER,
    "createdAt"       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"       TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Invoice_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Invoice_planCode_fkey" FOREIGN KEY ("planCode") REFERENCES "Plan"("code") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "Invoice_orderId_key"              ON "Invoice"("orderId");
CREATE INDEX        "Invoice_tenantId_idx"             ON "Invoice"("tenantId");
CREATE INDEX        "Invoice_tenantId_createdAt_idx"   ON "Invoice"("tenantId", "createdAt");
CREATE INDEX        "Invoice_status_idx"               ON "Invoice"("status");
CREATE INDEX        "Invoice_createdAt_idx"            ON "Invoice"("createdAt");
CREATE INDEX        "Invoice_provider_externalRef_idx" ON "Invoice"("provider", "externalRef");

-- Seed Plan default (harga rupiah integer)
-- PRO bulanan:  Rp 49.000  / 30 hari
-- PRO tahunan:  Rp 490.000 / 365 hari  (10× monthly, hemat 2 bulan)
INSERT INTO "Plan" ("code", "name", "price", "durationDays", "description", "isActive", "createdAt", "updatedAt")
VALUES
  ('PRO_MONTHLY', 'PRO Bulanan', 49000,  30,  'Langganan bulanan, semua fitur PRO aktif.',            true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('PRO_YEARLY',  'PRO Tahunan', 490000, 365, 'Langganan tahunan, hemat 2 bulan dibanding bulanan.',  true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);
