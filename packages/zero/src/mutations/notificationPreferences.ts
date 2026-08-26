import type { PostNotificationPreference } from "#mutations/types";

interface PostNotificationFields {
  notificationPreference: PostNotificationPreference | null;
  receiveNotifications: boolean;
}

interface ThreadNotificationFields {
  notificationsMuted: boolean | null;
  receiveNotifications: boolean;
}

export const canonicalPostNotificationFields = (
  notificationPreference: PostNotificationPreference,
) => ({
  notificationPreference,
  receiveNotifications: notificationPreference === "following",
});

export const canonicalThreadNotificationFields = (notificationsMuted: boolean) => ({
  notificationsMuted,
  receiveNotifications: !notificationsMuted,
});

export const resolvePostNotificationPreference = ({
  notificationPreference,
  receiveNotifications,
}: PostNotificationFields) =>
  notificationPreference ?? (receiveNotifications ? "following" : "muted");

export const resolveThreadNotificationMute = ({
  notificationsMuted,
  receiveNotifications,
}: ThreadNotificationFields) => notificationsMuted ?? !receiveNotifications;
