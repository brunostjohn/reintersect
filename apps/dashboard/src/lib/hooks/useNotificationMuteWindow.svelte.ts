import type { NotificationMuteChoice } from "@reintersect/zero/mutations";
import {
  isNotificationMuteActive,
  type NotificationMuteWindow,
  nextNotificationUnmuteAt,
} from "@reintersect/effect/schema";

export const NOTIFICATION_MUTE_TIMER_MAX_MS = 2_147_483_647;

export interface NotificationMute {
  readonly isReady: boolean;
  readonly isMuted: boolean;
  readonly isPending: boolean;
  readonly mutedAt: number | null;
  readonly mutedUntil: number | null;
  readonly setMute: (choice: NotificationMuteChoice) => Promise<unknown>;
}

export const useNotificationMuteWindow = (
  span: () => NotificationMuteWindow | null | undefined,
) => {
  let expiryEpoch = $state(0);

  const muteState = $derived.by(() => {
    void expiryEpoch;
    const now = Date.now();
    const current = span();

    return {
      isMuted: isNotificationMuteActive(current, now),
      nextUnmuteAt: nextNotificationUnmuteAt(current, now),
    };
  });

  $effect(() => {
    const { nextUnmuteAt } = muteState;
    if (nextUnmuteAt === null) return;

    const expiry = setTimeout(
      () => {
        expiryEpoch++;
      },
      Math.min(NOTIFICATION_MUTE_TIMER_MAX_MS, Math.max(0, nextUnmuteAt - Date.now())),
    );

    return () => clearTimeout(expiry);
  });

  return {
    get isMuted() {
      return muteState.isMuted;
    },
    get mutedAt() {
      return span()?.notificationsMutedAt ?? null;
    },
    get mutedUntil() {
      return span()?.notificationsMutedUntil ?? null;
    },
  };
};
