ALTER TABLE "StudioRunEvent" DROP CONSTRAINT IF EXISTS "StudioRunEvent_participantId_fkey";
ALTER TABLE "StudioRunEvent" DROP CONSTRAINT IF EXISTS "StudioRunEvent_sceneId_fkey";
ALTER TABLE "StudioRunEvent" DROP CONSTRAINT IF EXISTS "StudioRunEvent_actorId_fkey";
ALTER TABLE "StudioRunEvent" DROP CONSTRAINT IF EXISTS "StudioRunEvent_runId_fkey";
ALTER TABLE "StudioRunDestination" DROP CONSTRAINT IF EXISTS "StudioRunDestination_destinationId_fkey";
ALTER TABLE "StudioRunDestination" DROP CONSTRAINT IF EXISTS "StudioRunDestination_runId_fkey";
ALTER TABLE "StudioRun" DROP CONSTRAINT IF EXISTS "StudioRun_startedById_fkey";
ALTER TABLE "StudioRun" DROP CONSTRAINT IF EXISTS "StudioRun_eventId_fkey";
ALTER TABLE "StudioRun" DROP CONSTRAINT IF EXISTS "StudioRun_studioId_fkey";
ALTER TABLE "StudioRun" DROP CONSTRAINT IF EXISTS "StudioRun_workspaceId_fkey";

DROP TABLE IF EXISTS "StudioRunEvent";
DROP TABLE IF EXISTS "StudioRunDestination";
DROP TABLE IF EXISTS "StudioRun";

DROP TYPE IF EXISTS "StudioRunDestinationState";
DROP TYPE IF EXISTS "StudioRunStatus";
