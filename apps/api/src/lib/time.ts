export const hoursFromNow = (hours: number) => new Date(Date.now() + hours * 60 * 60 * 1000);
export const daysFromNow = (days: number) => new Date(Date.now() + days * 24 * 60 * 60 * 1000);
