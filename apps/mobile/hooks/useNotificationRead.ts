import type { NotificationKey } from "@reintersect/effect/schema";
import { useQuery, useZero } from "@reintersect/database/zero/react";
import { mutators, queries } from "@reintersect/zero";
import { useIsFocused } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { runMutation } from "@/lib/runMutation";

const UNREAD_NOTIFICATION_LIMIT = 100;

interface UnreadNotificationLike {
  readonly id: string;
  readonly readKeys: readonly string[];
  readonly isSnoozed: boolean;
}

const relevantUnreadFingerprint = (
  readKey: NotificationKey | undefined,
  unreadNotifications: readonly UnreadNotificationLike[] | undefined,
) => {
  if (!(readKey && unreadNotifications?.length)) return null;
  const candidates =
    unreadNotifications.length >= UNREAD_NOTIFICATION_LIMIT
      ? unreadNotifications
      : unreadNotifications.filter(
          (notification) => !notification.isSnoozed && notification.readKeys.includes(readKey),
        );
  if (candidates.length === 0) return null;
  return `${readKey}:${candidates.map((notification) => notification.id).join(",")}`;
};

export const useNotificationRead = (readKey: NotificationKey | undefined) => {
  const z = useZero();
  const isFocused = useIsFocused();
  const [isActive, setIsActive] = useState(AppState.currentState === "active");
  const markedFingerprint = useRef<string | null>(null);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) =>
      setIsActive(state === "active"),
    );
    return () => subscription.remove();
  }, []);

  const [unreadNotifications] = useQuery(
    queries.notifications.paginated({
      isRead: false,
      isArchived: false,
      dir: "backward",
      limit: UNREAD_NOTIFICATION_LIMIT,
    }),
  );

  useEffect(() => {
    if (!(isFocused && isActive && readKey)) {
      markedFingerprint.current = null;
      return;
    }
    const fingerprint = relevantUnreadFingerprint(readKey, unreadNotifications);
    if (fingerprint === null || markedFingerprint.current === fingerprint) return;
    markedFingerprint.current = fingerprint;
    runMutation(z.mutate(mutators.notifications.markReadByReadKey({ readKey })), { silent: true });
  }, [isActive, isFocused, readKey, unreadNotifications, z]);
};
