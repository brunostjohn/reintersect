export const activeNotificationMuteWhere = (now: Date) => ({
  notificationsMutedAt: { not: null },
  OR: [{ notificationsMutedUntil: null }, { notificationsMutedUntil: { gt: now } }],
});
