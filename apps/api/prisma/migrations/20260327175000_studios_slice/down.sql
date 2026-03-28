ALTER TABLE "Studio" DROP CONSTRAINT IF EXISTS "Studio_activeSceneId_fkey";
ALTER TABLE "StudioParticipant" DROP CONSTRAINT IF EXISTS "StudioParticipant_userId_fkey";
ALTER TABLE "StudioParticipant" DROP CONSTRAINT IF EXISTS "StudioParticipant_inviteId_fkey";
ALTER TABLE "StudioParticipant" DROP CONSTRAINT IF EXISTS "StudioParticipant_studioId_fkey";
ALTER TABLE "StudioInvite" DROP CONSTRAINT IF EXISTS "StudioInvite_createdById_fkey";
ALTER TABLE "StudioInvite" DROP CONSTRAINT IF EXISTS "StudioInvite_studioId_fkey";
ALTER TABLE "StudioScene" DROP CONSTRAINT IF EXISTS "StudioScene_createdById_fkey";
ALTER TABLE "StudioScene" DROP CONSTRAINT IF EXISTS "StudioScene_studioId_fkey";
ALTER TABLE "Studio" DROP CONSTRAINT IF EXISTS "Studio_createdById_fkey";
ALTER TABLE "Studio" DROP CONSTRAINT IF EXISTS "Studio_workspaceId_fkey";

DROP TABLE IF EXISTS "StudioParticipant";
DROP TABLE IF EXISTS "StudioInvite";
DROP TABLE IF EXISTS "StudioScene";
DROP TABLE IF EXISTS "Studio";

DROP TYPE IF EXISTS "StudioLayout";
DROP TYPE IF EXISTS "StudioParticipantState";
DROP TYPE IF EXISTS "StudioParticipantType";
DROP TYPE IF EXISTS "StudioRole";
DROP TYPE IF EXISTS "StudioStatus";
