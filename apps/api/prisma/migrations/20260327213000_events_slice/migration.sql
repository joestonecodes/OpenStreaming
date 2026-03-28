-- CreateEnum
CREATE TYPE "BroadcastEventStatus" AS ENUM ('DRAFT', 'SCHEDULED', 'LIVE', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "BroadcastEventMode" AS ENUM ('LIVE_STUDIO', 'PRE_RECORDED');

-- CreateEnum
CREATE TYPE "BroadcastEventPrivacy" AS ENUM ('PUBLIC', 'UNLISTED', 'PRIVATE');

-- CreateTable
CREATE TABLE "BroadcastEvent" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "studioId" TEXT,
    "createdById" TEXT NOT NULL,
    "duplicatedFromId" TEXT,
    "thumbnailAssetId" TEXT,
    "prerecordedAssetId" TEXT,
    "countdownAssetId" TEXT,
    "seriesId" TEXT,
    "title" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "description" TEXT,
    "status" "BroadcastEventStatus" NOT NULL DEFAULT 'DRAFT',
    "mode" "BroadcastEventMode" NOT NULL DEFAULT 'LIVE_STUDIO',
    "privacy" "BroadcastEventPrivacy" NOT NULL DEFAULT 'UNLISTED',
    "scheduledFor" TIMESTAMP(3),
    "expectedDurationMin" INTEGER,
    "tags" JSONB NOT NULL DEFAULT '[]',
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BroadcastEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BroadcastEventDestination" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "destinationId" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BroadcastEventDestination_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "BroadcastEvent_workspaceId_slug_key" ON "BroadcastEvent"("workspaceId", "slug");

-- CreateIndex
CREATE INDEX "BroadcastEvent_workspaceId_scheduledFor_idx" ON "BroadcastEvent"("workspaceId", "scheduledFor");

-- CreateIndex
CREATE INDEX "BroadcastEvent_workspaceId_status_idx" ON "BroadcastEvent"("workspaceId", "status");

-- CreateIndex
CREATE INDEX "BroadcastEvent_seriesId_idx" ON "BroadcastEvent"("seriesId");

-- CreateIndex
CREATE UNIQUE INDEX "BroadcastEventDestination_eventId_destinationId_key" ON "BroadcastEventDestination"("eventId", "destinationId");

-- CreateIndex
CREATE INDEX "BroadcastEventDestination_destinationId_idx" ON "BroadcastEventDestination"("destinationId");

-- AddForeignKey
ALTER TABLE "BroadcastEvent" ADD CONSTRAINT "BroadcastEvent_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BroadcastEvent" ADD CONSTRAINT "BroadcastEvent_studioId_fkey" FOREIGN KEY ("studioId") REFERENCES "Studio"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BroadcastEvent" ADD CONSTRAINT "BroadcastEvent_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BroadcastEvent" ADD CONSTRAINT "BroadcastEvent_duplicatedFromId_fkey" FOREIGN KEY ("duplicatedFromId") REFERENCES "BroadcastEvent"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BroadcastEvent" ADD CONSTRAINT "BroadcastEvent_thumbnailAssetId_fkey" FOREIGN KEY ("thumbnailAssetId") REFERENCES "Asset"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BroadcastEvent" ADD CONSTRAINT "BroadcastEvent_prerecordedAssetId_fkey" FOREIGN KEY ("prerecordedAssetId") REFERENCES "Asset"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BroadcastEvent" ADD CONSTRAINT "BroadcastEvent_countdownAssetId_fkey" FOREIGN KEY ("countdownAssetId") REFERENCES "Asset"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BroadcastEventDestination" ADD CONSTRAINT "BroadcastEventDestination_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "BroadcastEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BroadcastEventDestination" ADD CONSTRAINT "BroadcastEventDestination_destinationId_fkey" FOREIGN KEY ("destinationId") REFERENCES "Destination"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
