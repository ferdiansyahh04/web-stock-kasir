-- PlatformAdmin: user level platform (super-admin)
CREATE TABLE "PlatformAdmin" (
    "id"        SERIAL PRIMARY KEY,
    "username"  TEXT NOT NULL,
    "email"     TEXT,
    "name"      TEXT NOT NULL,
    "password"  TEXT NOT NULL,
    "role"      TEXT NOT NULL DEFAULT 'owner',
    "isActive"  BOOLEAN NOT NULL DEFAULT true,
    "lastLogin" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL
);

CREATE UNIQUE INDEX "PlatformAdmin_username_key" ON "PlatformAdmin"("username");

-- PlatformAction: audit log
CREATE TABLE "PlatformAction" (
    "id"        SERIAL PRIMARY KEY,
    "adminId"   INTEGER NOT NULL,
    "action"    TEXT NOT NULL,
    "tenantId"  INTEGER,
    "metadata"  TEXT,
    "ipAddress" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlatformAction_adminId_fkey" FOREIGN KEY ("adminId") REFERENCES "PlatformAdmin"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "PlatformAction_adminId_idx" ON "PlatformAction"("adminId");
CREATE INDEX "PlatformAction_createdAt_idx" ON "PlatformAction"("createdAt");
