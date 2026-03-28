ALTER TABLE "BroadcastEventDestination" DROP CONSTRAINT IF EXISTS "BroadcastEventDestination_destinationId_fkey";
ALTER TABLE "BroadcastEventDestination" DROP CONSTRAINT IF EXISTS "BroadcastEventDestination_eventId_fkey";
ALTER TABLE "BroadcastEvent" DROP CONSTRAINT IF EXISTS "BroadcastEvent_countdownAssetId_fkey";
ALTER TABLE "BroadcastEvent" DROP CONSTRAINT IF EXISTS "BroadcastEvent_prerecordedAssetId_fkey";
ALTER TABLE "BroadcastEvent" DROP CONSTRAINT IF EXISTS "BroadcastEvent_thumbnailAssetId_fkey";
ALTER TABLE "BroadcastEvent" DROP CONSTRAINT IF EXISTS "BroadcastEvent_duplicatedFromId_fkey";
ALTER TABLE "BroadcastEvent" DROP CONSTRAINT IF EXISTS "BroadcastEvent_createdById_fkey";
ALTER TABLE "BroadcastEvent" DROP CONSTRAINT IF EXISTS "BroadcastEvent_studioId_fkey";
ALTER TABLE "BroadcastEvent" DROP CONSTRAINT IF EXISTS "BroadcastEvent_workspaceId_fkey";

DROP TABLE IF EXISTS "BroadcastEventDestination";
DROP TABLE IF EXISTS "BroadcastEvent";

DROP TYPE IF EXISTS "BroadcastEventPrivacy";
DROP TYPE IF EXISTS "BroadcastEventMode";
DROP TYPE IF EXISTS "BroadcastEventStatus";
