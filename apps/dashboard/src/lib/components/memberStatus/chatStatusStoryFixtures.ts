import type { DisplayedStatus, MemberPresence } from "@reintersect/effect/schema";
import type { PresenceReaderInput } from "$lib/presence";
import type { ActivePresenceOverride } from "$lib/presence/types";
import { IN_MEETING_STATUS_EMOJI } from "@reintersect/effect/schema";

const HOUR_MILLIS = 3_600_000;

interface StoryMemberStatus {
  readonly presence: MemberPresence;
  readonly status: DisplayedStatus | null;
  readonly override: ActivePresenceOverride | null;
}

export const chatStatusStoryPresence = (now = Date.now()): PresenceReaderInput => {
  const members = new Map<string, StoryMemberStatus>([
    [
      "member-ada",
      {
        presence: "online",
        status: { kind: "custom", emoji: "🌴", text: "Back Monday", until: now + 50 * HOUR_MILLIS },
        override: null,
      },
    ],
    [
      "member-kai",
      { presence: "dnd", status: null, override: { override: "dnd", until: now + HOUR_MILLIS } },
    ],
    [
      "member-mira",
      {
        presence: "dnd",
        status: { kind: "custom", emoji: "custom:emoji-1", text: "Launch review", until: null },
        override: { override: "dnd", until: null },
      },
    ],
    [
      "member-theo",
      {
        presence: "online",
        status: { kind: "inMeeting", emoji: IN_MEETING_STATUS_EMOJI, since: now - HOUR_MILLIS / 6 },
        override: null,
      },
    ],
  ]);

  return {
    isOnline: (memberId) => (members.get(memberId)?.presence ?? "offline") !== "offline",
    presenceOf: (memberId) => members.get(memberId)?.presence ?? "offline",
    statusOf: (memberId) => members.get(memberId)?.status ?? null,
    overrideOf: (memberId) => members.get(memberId)?.override ?? null,
  };
};
