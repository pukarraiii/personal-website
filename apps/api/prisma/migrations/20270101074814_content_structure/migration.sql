-- CreateEnum
CREATE TYPE "MenuKind" AS ENUM ('PRIMARY', 'FOOTER');

-- AlterTable
ALTER TABLE "content_item" ADD COLUMN     "system" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "category" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "category_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tag" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "tag_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "menu_entry" (
    "id" TEXT NOT NULL,
    "menu" "MenuKind" NOT NULL,
    "label" TEXT NOT NULL,
    "contentId" TEXT,
    "url" TEXT,
    "position" INTEGER NOT NULL,
    "visible" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "menu_entry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "category_slug_key" ON "category"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "tag_slug_key" ON "tag"("slug");

-- CreateIndex
CREATE INDEX "menu_entry_contentId_idx" ON "menu_entry"("contentId");

-- CreateIndex
CREATE UNIQUE INDEX "menu_entry_menu_position_key" ON "menu_entry"("menu", "position");

-- AddForeignKey
ALTER TABLE "menu_entry" ADD CONSTRAINT "menu_entry_contentId_fkey" FOREIGN KEY ("contentId") REFERENCES "content_item"("id") ON DELETE CASCADE ON UPDATE CASCADE;
