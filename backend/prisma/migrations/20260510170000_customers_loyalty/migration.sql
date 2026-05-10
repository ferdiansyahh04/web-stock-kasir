-- Loyalty settings di Tenant
ALTER TABLE "Tenant"
  ADD COLUMN "loyaltyEnabled"    BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "loyaltyEarnRate"   INTEGER NOT NULL DEFAULT 1000,
  ADD COLUMN "loyaltyRedeemRate" INTEGER NOT NULL DEFAULT 1;

-- Customer model
CREATE TABLE "Customer" (
    "id"                SERIAL PRIMARY KEY,
    "tenantId"          INTEGER NOT NULL,
    "name"              TEXT NOT NULL,
    "phone"             TEXT NOT NULL,
    "email"             TEXT,
    "address"           TEXT,
    "notes"             TEXT,
    "totalPoints"       INTEGER NOT NULL DEFAULT 0,
    "totalSpending"     DOUBLE PRECISION NOT NULL DEFAULT 0,
    "transactionCount"  INTEGER NOT NULL DEFAULT 0,
    "lastTransactionAt" TIMESTAMP(3),
    "isActive"          BOOLEAN NOT NULL DEFAULT true,
    "createdAt"         TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"         TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Customer_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "Customer_tenantId_phone_key" ON "Customer"("tenantId", "phone");
CREATE INDEX "Customer_tenantId_idx" ON "Customer"("tenantId");
CREATE INDEX "Customer_tenantId_name_idx" ON "Customer"("tenantId", "name");

-- Transaction tambahan field
ALTER TABLE "Transaction"
  ADD COLUMN "customerId"     INTEGER,
  ADD COLUMN "pointsEarned"   INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "pointsRedeemed" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "Transaction"
  ADD CONSTRAINT "Transaction_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "Transaction_tenantId_customerId_idx" ON "Transaction"("tenantId", "customerId");
