export const broadcastEventStatuses = ["DRAFT", "SCHEDULED", "LIVE", "COMPLETED", "CANCELLED"] as const;

export const broadcastEventModes = ["LIVE_STUDIO", "PRE_RECORDED"] as const;

export const broadcastEventPrivacies = ["PUBLIC", "UNLISTED", "PRIVATE"] as const;

export const broadcastEventRecurrences = ["NONE", "DAILY", "WEEKLY", "MONTHLY"] as const;

export const broadcastEventStatusLabels: Record<(typeof broadcastEventStatuses)[number], string> = {
  DRAFT: "Draft",
  SCHEDULED: "Scheduled",
  LIVE: "Live",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled"
};

export const broadcastEventModeLabels: Record<(typeof broadcastEventModes)[number], string> = {
  LIVE_STUDIO: "Live Studio",
  PRE_RECORDED: "Pre-recorded"
};

export const broadcastEventPrivacyLabels: Record<(typeof broadcastEventPrivacies)[number], string> = {
  PUBLIC: "Public",
  UNLISTED: "Unlisted",
  PRIVATE: "Private"
};

export const broadcastEventRecurrenceLabels: Record<(typeof broadcastEventRecurrences)[number], string> = {
  NONE: "Does not repeat",
  DAILY: "Repeats daily",
  WEEKLY: "Repeats weekly",
  MONTHLY: "Repeats monthly"
};
