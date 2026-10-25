import type { Call, CallParticipant } from "@reintersect/database/generatedClient";
import type { Effect } from "effect";
import type { CallChatCustomEmoji, CallChatReactionSummary } from "#schema/callChatReaction";

export type CallIdentityKind = "member" | "guest" | "agent" | "external" | "voice";

export interface ParsedCallIdentity {
  readonly kind: CallIdentityKind;
  readonly id: string;
}

export interface ParsedVoiceIdentity {
  readonly deviceParticipantId: string;
  readonly voiceIndex: number;
}

export type CallActor =
  | { readonly kind: "member"; readonly memberId: string }
  | { readonly kind: "external"; readonly actorId: string };

export interface ExternalParticipantName {
  readonly name: string;
  readonly workspaceName: string | null;
}

export interface LiveExternalActor {
  readonly id: string;
  readonly displayName: string | null;
  readonly externalWorkspaceName: string | null;
}

export type CallGuestState = "scheduled" | "lobby" | "joinable" | "ended";

export type CallEventKind = "callStarted" | "callEnded";

export interface GuestCredential {
  readonly participantId: string;
  readonly secret: string;
}

export type CallTiming = Pick<Call, "status" | "scheduledFor" | "startedAt">;

export type CallPresenceSnapshot = Pick<
  Call,
  "status" | "scheduledFor" | "startedAt" | "presentMemberCount"
>;

export interface ScheduleCallCapOptions {
  readonly callId: string;
  readonly startedAtMs: number;
}

export interface ScheduleCallFinalizeSideEffectOptions {
  readonly callId: string;
  readonly processingAttempt: number;
}

export interface ScheduleCallListenSideEffectOptions {
  readonly callId: string;
}

export interface SettleDmCallSideEffectOptions {
  readonly callId: string;
}

export interface NotifyCallStartedOptions {
  readonly callId: string;
  readonly starter: CallActor;
}

export interface CallSideEffectsShape {
  readonly scheduleFinalize: (
    options: ScheduleCallFinalizeSideEffectOptions,
  ) => Effect.Effect<void>;
  readonly scheduleCap: (options: ScheduleCallCapOptions) => Effect.Effect<void>;
  readonly scheduleListen: (options: ScheduleCallListenSideEffectOptions) => Effect.Effect<void>;
  readonly notifyStarted: (options: NotifyCallStartedOptions) => Effect.Effect<void>;
  readonly removeCallNotifications: (callId: string) => Effect.Effect<void>;
  readonly invalidatePublicPages: (callId: string) => Effect.Effect<void>;
  readonly settleDmCall: (options: SettleDmCallSideEffectOptions) => Effect.Effect<void>;
}

export interface CallParticipantDisplaySource extends Pick<CallParticipant, "kind" | "guestName"> {
  readonly member: {
    readonly user: {
      readonly name: string;
      readonly firstName: string | null;
      readonly lastName: string | null;
    };
  } | null;
  readonly actor?: { readonly externalWorkspaceName: string | null } | null;
  readonly person?: { readonly name: string } | null;
  readonly voiceIndex?: number | null;
  readonly voiceNumber?: number | null;
}

export interface CallChatMessageView {
  readonly id: string;
  readonly participantId: string;
  readonly kind: CallParticipant["kind"];
  readonly memberId: string | null;
  readonly name: string;
  readonly workspaceName?: string;
  readonly image: string | null;
  readonly imageTransformedAt: number | null;
  readonly body: string;
  readonly createdAt: string;
  readonly reactions: readonly CallChatReactionSummary[];
  readonly customEmoji: readonly CallChatCustomEmoji[];
}

export interface CircleCallRelations extends Pick<Call, "teamId" | "postId"> {
  readonly team: unknown;
  readonly post: unknown;
}

export interface PresenceCounts {
  readonly presentCount: number;
  readonly presentMemberCount: number;
}
