export interface NotificationMuteWindow {
  readonly notificationsMutedAt: number | null;
  readonly notificationsMutedUntil: number | null;
}

export const nextNotificationUnmuteAt = (
  span: NotificationMuteWindow | null | undefined,
  now: number,
) => {
  if (span?.notificationsMutedAt == null) return null;

  const mutedUntil = span.notificationsMutedUntil;
  if (mutedUntil == null || mutedUntil <= now) return null;

  return mutedUntil;
};

export const isNotificationMuteActive = (
  span: NotificationMuteWindow | null | undefined,
  now: number,
) =>
  span?.notificationsMutedAt != null &&
  (span.notificationsMutedUntil == null || span.notificationsMutedUntil > now);
