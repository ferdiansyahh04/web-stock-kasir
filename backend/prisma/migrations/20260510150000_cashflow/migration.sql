-- CashFlow: pencatatan kas operasional non-penjualan
CREATE TABLE "CashFlow" (
    "id"        SERIAL PRIMARY KEY,
    "tenantId"  INTEGER NOT NULL,
    "type"      TEXT NOT NULL,
    "category"  TEXT NOT NULL,
    "amount"    DOUBLE PRECISION NOT NULL,
    "note"      TEXT,
    "userId"    INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CashFlow_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "CashFlow_userId_fkey"   FOREIGN KEY ("userId")   REFERENCES "User"("id")   ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "CashFlow_tenantId_idx" ON "CashFlow"("tenantId");
CREATE INDEX "CashFlow_tenantId_createdAt_idx" ON "CashFlow"("tenantId", "createdAt");
CREATE INDEX "CashFlow_tenantId_type_idx" ON "CashFlow"("tenantId", "type");
