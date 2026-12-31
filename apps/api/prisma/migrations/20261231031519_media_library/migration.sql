-- CreateEnum
CREATE TYPE "MediaKind" AS ENUM ('IMAGE', 'VECTOR', 'DOCUMENT');

-- CreateTable
CREATE TABLE "media_asset" (
    "id" TEXT NOT NULL,
    "kind" "MediaKind" NOT NULL,
    "mimeType" TEXT NOT NULL,
    "originalName" TEXT NOT NULL,
    "title" TEXT,
    "altText" TEXT,
    "decorative" BOOLEAN NOT NULL DEFAULT false,
    "caption" TEXT,
    "width" INTEGER,
    "height" INTEGER,
    "bytes" INTEGER NOT NULL,
    "files" JSONB NOT NULL,
    "generation" INTEGER NOT NULL DEFAULT 1,
    "uploadedById" TEXT,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "media_asset_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "media_asset_kind_createdAt_idx" ON "media_asset"("kind", "createdAt");

-- CreateIndex
CREATE INDEX "media_asset_createdAt_idx" ON "media_asset"("createdAt");
