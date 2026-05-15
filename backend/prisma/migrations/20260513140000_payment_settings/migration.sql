-- Pengaturan pembayaran toko (Posiva tidak terima uang, hanya display ke kasir).
ALTER TABLE "Tenant" ADD COLUMN "bankName"          TEXT;
ALTER TABLE "Tenant" ADD COLUMN "bankAccountNumber" TEXT;
ALTER TABLE "Tenant" ADD COLUMN "bankAccountHolder" TEXT;
ALTER TABLE "Tenant" ADD COLUMN "qrisImageUrl"      TEXT;
ALTER TABLE "Tenant" ADD COLUMN "qrisMerchantName"  TEXT;

-- Audit confirm pembayaran non-tunai di Transaction.
ALTER TABLE "Transaction" ADD COLUMN "paymentConfirmedAt" TIMESTAMP(3);
ALTER TABLE "Transaction" ADD COLUMN "paymentConfirmedBy" INTEGER;
ALTER TABLE "Transaction" ADD COLUMN "paymentRef"         TEXT;
