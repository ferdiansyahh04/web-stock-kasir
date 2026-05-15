-- SEC6: Refresh token storage. Plaintext secret tidak pernah disimpan —
-- hanya sha256(secret) di kolom secretHash.
CREATE TABLE "RefreshToken" (
    "id"            TEXT NOT NULL,
    "family"        TEXT NOT NULL,
    "userId"        INTEGER NOT NULL,
    "tenantId"      INTEGER NOT NULL,
    "secretHash"    TEXT NOT NULL,
    "expiresAt"     TIMESTAMP(3) NOT NULL,
    "createdAt"     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "rotatedAt"     TIMESTAMP(3),
    "replacedById"  TEXT,
    "revokedAt"     TIMESTAMP(3),
    "revokedReason" TEXT,
    "lastUsedIp"    TEXT,
    "userAgent"     TEXT,

    CONSTRAINT "RefreshToken_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "RefreshToken_userId_fkey"
      FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "RefreshToken_tenantId_fkey"
      FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "RefreshToken_userId_idx"    ON "RefreshToken"("userId");
CREATE INDEX "RefreshToken_tenantId_idx"  ON "RefreshToken"("tenantId");
CREATE INDEX "RefreshToken_family_idx"    ON "RefreshToken"("family");
CREATE INDEX "RefreshToken_expiresAt_idx" ON "RefreshToken"("expiresAt");
