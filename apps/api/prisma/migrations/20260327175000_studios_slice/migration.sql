-- CreateEnum
CREATE TYPE "StudioStatus" AS ENUM ('DRAFT', 'REHEARSAL', 'LIVE', 'ENDED');

-- CreateEnum
CREATE TYPE "StudioRole" AS ENUM ('HOST', 'PRODUCER', 'GUEST');

-- CreateEnum
CREATE TYPE "StudioParticipantType" AS ENUM ('MEMBER', 'GUEST');

-- CreateEnum
CREATE TYPE "StudioParticipantState" AS ENUM ('GREENROOM', 'BACKSTAGE', 'ON_STAGE', 'REMOVED', 'LEFT');

-- CreateEnum
CREATE TYPE "StudioLayout" AS ENUM ('SINGLE', 'INTERVIEW', 'GRID', 'SCREEN_SHARE', 'PIP', 'MEDIA');

-- CreateTable
CREATE TABLE "Studio" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "activeSceneId" TEXT,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "status" "StudioStatus" NOT NULL DEFAULT 'DRAFT',
    "isReusable" BOOLEAN NOT NULL DEFAULT true,
    "settings" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Studio_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StudioScene" (
    "id" TEXT NOT NULL,
    "studioId" TEXT NOT NULL,
    "createdById" TEXT,
    "name" TEXT NOT NULL,
    "layout" "StudioLayout" NOT NULL,
    "config" JSONB NOT NULL DEFAULT '{}',
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StudioScene_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StudioInvite" (
    "id" TEXT NOT NULL,
    "studioId" TEXT NOT NULL,
    "createdById" TEXT,
    "role" "StudioRole" NOT NULL DEFAULT 'GUEST',
    "email" TEXT,
    "label" TEXT,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StudioInvite_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StudioParticipant" (
    "id" TEXT NOT NULL,
    "studioId" TEXT NOT NULL,
    "inviteId" TEXT,
    "userId" TEXT,
    "accessTokenHash" TEXT,
    "displayName" TEXT NOT NULL,
    "participantType" "StudioParticipantType" NOT NULL,
    "role" "StudioRole" NOT NULL,
    "state" "StudioParticipantState" NOT NULL DEFAULT 'GREENROOM',
    "isReady" BOOLEAN NOT NULL DEFAULT false,
    "notes" TEXT,
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3),
    "leftAt" TIMESTAMP(3),
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StudioParticipant_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Studio_workspaceId_createdAt_idx" ON "Studio"("workspaceId", "createdAt");

-- CreateIndex
CREATE INDEX "StudioScene_studioId_position_idx" ON "StudioScene"("studioId", "position");

-- CreateIndex
CREATE UNIQUE INDEX "StudioInvite_tokenHash_key" ON "StudioInvite"("tokenHash");

-- CreateIndex
CREATE INDEX "StudioInvite_studioId_createdAt_idx" ON "StudioInvite"("studioId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "StudioParticipant_accessTokenHash_key" ON "StudioParticipant"("accessTokenHash");

-- CreateIndex
CREATE INDEX "StudioParticipant_studioId_state_idx" ON "StudioParticipant"("studioId", "state");

-- CreateIndex
CREATE INDEX "StudioParticipant_studioId_role_idx" ON "StudioParticipant"("studioId", "role");

-- AddForeignKey
ALTER TABLE "Studio" ADD CONSTRAINT "Studio_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Studio" ADD CONSTRAINT "Studio_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudioScene" ADD CONSTRAINT "StudioScene_studioId_fkey" FOREIGN KEY ("studioId") REFERENCES "Studio"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudioScene" ADD CONSTRAINT "StudioScene_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudioInvite" ADD CONSTRAINT "StudioInvite_studioId_fkey" FOREIGN KEY ("studioId") REFERENCES "Studio"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudioInvite" ADD CONSTRAINT "StudioInvite_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudioParticipant" ADD CONSTRAINT "StudioParticipant_studioId_fkey" FOREIGN KEY ("studioId") REFERENCES "Studio"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudioParticipant" ADD CONSTRAINT "StudioParticipant_inviteId_fkey" FOREIGN KEY ("inviteId") REFERENCES "StudioInvite"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudioParticipant" ADD CONSTRAINT "StudioParticipant_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Studio" ADD CONSTRAINT "Studio_activeSceneId_fkey" FOREIGN KEY ("activeSceneId") REFERENCES "StudioScene"("id") ON DELETE SET NULL ON UPDATE CASCADE;
