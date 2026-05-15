-- Idempotency key untuk operasi sensitif (POST /transactions, dst).
-- Composite PK (tenantId, scope, key) supaya tenant berbeda boleh pakai key
-- yang sama tanpa konflik.
CREATE TABLE "IdempotencyKey" (
    "key"           TEXT    NOT NULL,
    "tenantId"      INTEGER NOT NULL,
    "userId"        INTEGER NOT NULL,
    "scope"         TEXT    NOT NULL,
    "transactionId" INTEGER,
    "responseJson"  JSONB   NOT NULL DEFAULT '{}'::jsonb,
    "createdAt"     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"     TIMESTAMP(3) NOT NULL,

    CONSTRAINT "IdempotencyKey_pkey" PRIMARY KEY ("tenantId", "scope", "key"),
    CONSTRAINT "IdempotencyKey_tenantId_fkey"
      FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id")
      ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "IdempotencyKey_createdAt_idx" ON "IdempotencyKey"("createdAt");
