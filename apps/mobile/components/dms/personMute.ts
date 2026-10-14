import type { NotificationMutePreset } from "@reintersect/zero/mutations";
import { createId } from "@paralleldrive/cuid2";
import { isNotificationMuteActive, type NotificationMuteWindow } from "@reintersect/effect/schema";
import { mutators } from "@reintersect/zero";
import { describeNotificationMute } from "@/components/notifications/notificationMute";

export const personMuteState = (conversation: NotificationMuteWindow | undefined, now: number) => ({
  muted: isNotificationMuteActive(conversation, now),
  muteDescription: describeNotificationMute({
    mutedAt: conversation?.notificationsMutedAt ?? null,
    mutedUntil: conversation?.notificationsMutedUntil ?? null,
  }),
});

export const personMuteRequest = (personId: string, preset: NotificationMutePreset | null) =>
  preset === null
    ? mutators.message.unmute({ fromMemberId: personId })
    : mutators.message.mute({ conversationId: createId(), fromMemberId: personId, preset });
