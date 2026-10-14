import type { MemberPresenceOverride, MemberStatusDuration } from "@reintersect/effect/schema";

export type PresenceChoice = "online" | MemberPresenceOverride;

export interface StatusView {
  readonly emoji: string;
  readonly text: string | null;
  readonly until: number | null;
}

export interface CustomStatusSource {
  readonly customStatusEmoji: string | null;
  readonly customStatusText: string | null;
  readonly customStatusUntil: number | null;
}

export interface MemberStatusSource extends CustomStatusSource {
  readonly inCallSince: number | null;
}

export interface PresenceOverrideSource {
  readonly presenceOverride: MemberPresenceOverride | null;
  readonly presenceOverrideUntil: number | null;
}

export interface ActivePresenceOverride {
  readonly override: MemberPresenceOverride;
  readonly until: number | null;
}

export interface CustomStatusPreset {
  readonly emoji: string;
  readonly text: string;
  readonly duration: MemberStatusDuration;
}
