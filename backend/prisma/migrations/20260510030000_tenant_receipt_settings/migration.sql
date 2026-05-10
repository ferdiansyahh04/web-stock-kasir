-- Tambah kolom pengaturan struk ke tabel Tenant
ALTER TABLE "Tenant"
  ADD COLUMN "receiptAddress" TEXT,
  ADD COLUMN "receiptPhone"   TEXT,
  ADD COLUMN "receiptFooter"  TEXT,
  ADD COLUMN "receiptPaper"   TEXT NOT NULL DEFAULT '80mm';
