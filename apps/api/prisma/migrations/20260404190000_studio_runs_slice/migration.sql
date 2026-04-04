-- CreateEnum
CREATE TYPE "StudioRunStatus" AS ENUM ('REHEARSAL', 'LIVE', 'ENDED');

-- CreateEnum
CREATE TYPE "StudioRunDestinationState" AS ENUM ('READY', 'STANDBY', 'LIVE', 'ENDED', 'FAILED');

-- CreateTable
CREATE TABLE "StudioRun" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "studioId" TEXT NOT NULL,
    "eventId" TEXT,
    "startedById" TEXT,
    "status" "StudioRunStatus" NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StudioRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StudioRunDestination" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "destinationId" TEXT NOT NULL,
    "eventDestinationId" TEXT,
    "position" INTEGER NOT NULL DEFAULT 0,
    "name" TEXT NOT NULL,
    "provider" "DestinationProvider" NOT NULL,
    "state" "StudioRunDestinationState" NOT NULL DEFAULT 'READY',
    "healthNote" TEXT,
    "lastError" TEXT,
    "retryCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StudioRunDestination_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StudioRunEvent" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "actorId" TEXT,
    "sceneId" TEXT,
    "participantId" TEXT,
    "eventType" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StudioRunEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "StudioRun_workspaceId_startedAt_idx" ON "StudioRun"("workspaceId", "startedAt");

-- CreateIndex
CREATE INDEX "StudioRun_studioId_startedAt_idx" ON "StudioRun"("studioId", "startedAt");

-- CreateIndex
CREATE INDEX "StudioRun_eventId_idx" ON "StudioRun"("eventId");

-- CreateIndex
CREATE UNIQUE INDEX "StudioRun_studioId_active_key" ON "StudioRun"("studioId") WHERE "endedAt" IS NULL;

-- CreateIndex
CREATE UNIQUE INDEX "StudioRunDestination_runId_destinationId_key" ON "StudioRunDestination"("runId", "destinationId");

-- CreateIndex
CREATE INDEX "StudioRunDestination_runId_position_idx" ON "StudioRunDestination"("runId", "position");

-- CreateIndex
CREATE INDEX "StudioRunDestination_destinationId_idx" ON "StudioRunDestination"("destinationId");

-- CreateIndex
CREATE INDEX "StudioRunEvent_runId_occurredAt_idx" ON "StudioRunEvent"("runId", "occurredAt");

-- CreateIndex
CREATE INDEX "StudioRunEvent_sceneId_idx" ON "StudioRunEvent"("sceneId");

-- CreateIndex
CREATE INDEX "StudioRunEvent_participantId_idx" ON "StudioRunEvent"("participantId");

-- AddForeignKey
ALTER TABLE "StudioRun" ADD CONSTRAINT "StudioRun_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudioRun" ADD CONSTRAINT "StudioRun_studioId_fkey" FOREIGN KEY ("studioId") REFERENCES "Studio"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudioRun" ADD CONSTRAINT "StudioRun_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "BroadcastEvent"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudioRun" ADD CONSTRAINT "StudioRun_startedById_fkey" FOREIGN KEY ("startedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudioRunDestination" ADD CONSTRAINT "StudioRunDestination_runId_fkey" FOREIGN KEY ("runId") REFERENCES "StudioRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudioRunDestination" ADD CONSTRAINT "StudioRunDestination_destinationId_fkey" FOREIGN KEY ("destinationId") REFERENCES "Destination"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudioRunEvent" ADD CONSTRAINT "StudioRunEvent_runId_fkey" FOREIGN KEY ("runId") REFERENCES "StudioRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudioRunEvent" ADD CONSTRAINT "StudioRunEvent_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudioRunEvent" ADD CONSTRAINT "StudioRunEvent_sceneId_fkey" FOREIGN KEY ("sceneId") REFERENCES "StudioScene"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudioRunEvent" ADD CONSTRAINT "StudioRunEvent_participantId_fkey" FOREIGN KEY ("participantId") REFERENCES "StudioParticipant"("id") ON DELETE SET NULL ON UPDATE CASCADE;
