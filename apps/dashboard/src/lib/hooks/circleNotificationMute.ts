export interface CircleNotificationMuteMember {
  notificationsMutedAt: number | null;
  notificationsMutedUntil: number | null;
}

export const getNextCircleNotificationUnmuteAt = (
  member: CircleNotificationMuteMember | null | undefined,
  now: number,
) => {
  if (member?.notificationsMutedAt == null) return null;

  const mutedUntil = member.notificationsMutedUntil;
  if (mutedUntil === null || mutedUntil <= now) return null;

  return mutedUntil;
};

export const isCircleNotificationMuted = (
  member: CircleNotificationMuteMember | null | undefined,
  now: number,
) =>
  member?.notificationsMutedAt != null &&
  (member.notificationsMutedUntil === null ||
    getNextCircleNotificationUnmuteAt(member, now) !== null);
