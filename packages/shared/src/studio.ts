export const studioStatuses = ["DRAFT", "REHEARSAL", "LIVE", "ENDED"] as const;
export type StudioStatusValue = (typeof studioStatuses)[number];

export const studioRoles = ["HOST", "PRODUCER", "GUEST"] as const;
export type StudioRoleValue = (typeof studioRoles)[number];

export const studioParticipantTypes = ["MEMBER", "GUEST"] as const;
export type StudioParticipantTypeValue = (typeof studioParticipantTypes)[number];

export const studioParticipantStates = ["GREENROOM", "BACKSTAGE", "ON_STAGE", "REMOVED", "LEFT"] as const;
export type StudioParticipantStateValue = (typeof studioParticipantStates)[number];

export const studioLayouts = ["SINGLE", "INTERVIEW", "GRID", "SCREEN_SHARE", "PIP", "MEDIA"] as const;
export type StudioLayoutValue = (typeof studioLayouts)[number];

export const STUDIO_STAGE_PARTICIPANT_LIMIT = 10;
export const STUDIO_TOTAL_PARTICIPANT_LIMIT = 15;

export const studioLayoutLabels: Record<StudioLayoutValue, string> = {
  SINGLE: "Single speaker",
  INTERVIEW: "Interview split",
  GRID: "Grid",
  SCREEN_SHARE: "Screen share",
  PIP: "Picture in picture",
  MEDIA: "Full-screen media"
};

export const studioParticipantStateLabels: Record<StudioParticipantStateValue, string> = {
  GREENROOM: "Greenroom",
  BACKSTAGE: "Backstage",
  ON_STAGE: "On stage",
  REMOVED: "Removed",
  LEFT: "Left"
};

export const studioStatusLabels: Record<StudioStatusValue, string> = {
  DRAFT: "Draft",
  REHEARSAL: "Rehearsal",
  LIVE: "Live",
  ENDED: "Ended"
};

export const studioRoleLabels: Record<StudioRoleValue, string> = {
  HOST: "Host",
  PRODUCER: "Producer",
  GUEST: "Guest"
};
