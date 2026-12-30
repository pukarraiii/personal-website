-- CreateEnum
CREATE TYPE "ContentState" AS ENUM ('DRAFT', 'SCHEDULED', 'PUBLISHED', 'UNPUBLISHED', 'TRASH');

-- CreateEnum
CREATE TYPE "ContentType" AS ENUM ('SERVICE', 'PROJECT', 'TESTIMONIAL', 'PROFILE_ENTRY', 'PAGE', 'HOME_SECTION');

-- CreateTable
CREATE TABLE "content_item" (
    "id" TEXT NOT NULL,
    "type" "ContentType" NOT NULL,
    "title" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "state" "ContentState" NOT NULL DEFAULT 'DRAFT',
    "draft" JSONB NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "publishedVersionId" TEXT,
    "publishedSlug" TEXT,
    "scheduledFor" TIMESTAMPTZ,
    "publishedAt" TIMESTAMPTZ,
    "trashedAt" TIMESTAMPTZ,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "content_item_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "content_version" (
    "id" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "content" JSONB NOT NULL,
    "authorId" TEXT,
    "reason" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "content_version_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "redirect" (
    "id" TEXT NOT NULL,
    "fromPath" TEXT NOT NULL,
    "toPath" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "redirect_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "site_setting" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updatedById" TEXT,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "site_setting_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE UNIQUE INDEX "content_item_publishedVersionId_key" ON "content_item"("publishedVersionId");

-- CreateIndex
CREATE INDEX "content_item_state_scheduledFor_idx" ON "content_item"("state", "scheduledFor");

-- CreateIndex
CREATE INDEX "content_item_type_state_sortOrder_idx" ON "content_item"("type", "state", "sortOrder");

-- CreateIndex
CREATE INDEX "content_item_state_trashedAt_idx" ON "content_item"("state", "trashedAt");

-- CreateIndex
CREATE UNIQUE INDEX "content_item_type_slug_key" ON "content_item"("type", "slug");

-- CreateIndex
CREATE INDEX "content_version_itemId_createdAt_idx" ON "content_version"("itemId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "content_version_itemId_number_key" ON "content_version"("itemId", "number");

-- CreateIndex
CREATE UNIQUE INDEX "redirect_fromPath_key" ON "redirect"("fromPath");

-- CreateIndex
CREATE INDEX "redirect_toPath_idx" ON "redirect"("toPath");

-- AddForeignKey
ALTER TABLE "content_item" ADD CONSTRAINT "content_item_publishedVersionId_fkey" FOREIGN KEY ("publishedVersionId") REFERENCES "content_version"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "content_version" ADD CONSTRAINT "content_version_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "content_item"("id") ON DELETE CASCADE ON UPDATE CASCADE;
