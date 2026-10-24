import type { Effect } from "effect";
import { Data, Schema } from "effect";

export type VoiceUnit = Data.TaggedEnum<{
  Conversation: { readonly postId: string };
  Message: { readonly messageId: string };
}>;

export const VoiceUnit = Data.taggedEnum<VoiceUnit>();

export const VOICE_SPEAKERS = [
  "ambient",
  "overlap",
  "hint",
  "why_note",
  "routine",
  "watch",
  "run_steer",
] as const;

export type VoiceSpeaker = (typeof VOICE_SPEAKERS)[number];

export type VoiceHolder = "agent_turn" | "proactive" | "hint" | "why_note";

export interface VoiceHolding {
  readonly by: VoiceHolder;
  readonly at: Date;
}

export interface VoiceOwnRow {
  readonly by: VoiceHolder;
  readonly id: string;
}

export interface VoiceTakenByOptions {
  readonly unit: VoiceUnit;
  readonly since: Date;
  readonly speaker: VoiceSpeaker;
  readonly own?: VoiceOwnRow;
}

export interface VoiceFreeOptions {
  readonly units: ReadonlyArray<VoiceUnit>;
  readonly speaker: VoiceSpeaker;
  readonly now: Date;
  readonly own?: VoiceOwnRow;
}

export interface WithVoiceOptions<A, E, R> {
  readonly units: ReadonlyArray<VoiceUnit>;
  readonly speaker: VoiceSpeaker;
  readonly write: Effect.Effect<A, E, R>;
  readonly own?: VoiceOwnRow;
}

export interface MessageVoiceUnitsOptions {
  readonly messageId: string;
  readonly postId: string | null;
}

export interface VoiceHeld extends VoiceHolding {
  readonly _tag: "VoiceHeld";
  readonly unit: VoiceUnit;
}

export const VoiceHeld = Data.tagged<VoiceHeld>("VoiceHeld");

export interface VoiceFree {
  readonly _tag: "VoiceFree";
}

export const VoiceFree = Data.tagged<VoiceFree>("VoiceFree");

export interface VoiceSpoke<A> {
  readonly _tag: "VoiceSpoke";
  readonly value: A;
}

export const voiceSpoke = <A>(value: A) => Data.tagged<VoiceSpoke<A>>("VoiceSpoke")({ value });

export type VoiceCheck = VoiceFree | VoiceHeld;

export type VoiceClaim<A> = VoiceSpoke<A> | VoiceHeld;

export class VoiceLockTimeoutError extends Schema.TaggedError<VoiceLockTimeoutError>()(
  "VoiceLockTimeoutError",
  { lockId: Schema.String },
) {}
