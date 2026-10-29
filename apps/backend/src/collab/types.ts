import type {
  ConversationChangeSource,
  StoryActorKind,
  StoryBlockOwner,
} from "@reintersect/database/generatedClient";
import type { StoryGate } from "@reintersect/effect/schema";
import type { StoryOpResult } from "@reintersect/story-doc";
import type { Node } from "@tiptap/pm/model";
import { Data, type Option, Schema } from "effect";

export interface CollabContext {
  readonly storyId: string;
  readonly memberId: string;
  readonly organizationId: string;
  readonly sigHash: string;
  readonly gates: ReadonlyArray<StoryGate>;
  readonly room: string;
}

export class StoryNotFoundError extends Schema.TaggedError<StoryNotFoundError>()(
  "StoryNotFoundError",
  { storyId: Schema.String },
) {}

export class StoryViewStaleError extends Schema.TaggedError<StoryViewStaleError>()(
  "StoryViewStaleError",
  { storyId: Schema.String, room: Schema.String },
) {}

export class StoryClientOutdatedError extends Schema.TaggedError<StoryClientOutdatedError>()(
  "StoryClientOutdatedError",
  { storyId: Schema.String },
) {}

export class StoryFencedError extends Schema.TaggedError<StoryFencedError>()("StoryFencedError", {
  storyId: Schema.String,
  fenceToken: Schema.Int,
}) {}

export const StoryOwnerUnavailableReasonSchema = Schema.Literal("timeout", "unreachable");

export type StoryOwnerUnavailableReason = typeof StoryOwnerUnavailableReasonSchema.Type;

export class StoryOwnerUnavailableError extends Schema.TaggedError<StoryOwnerUnavailableError>()(
  "StoryOwnerUnavailableError",
  { storyId: Schema.String, reason: StoryOwnerUnavailableReasonSchema },
) {}

export class StoryNotOwnerError extends Schema.TaggedError<StoryNotOwnerError>()(
  "StoryNotOwnerError",
  { storyId: Schema.String },
) {}

export class StoryLeakRefusedError extends Schema.TaggedError<StoryLeakRefusedError>()(
  "StoryLeakRefusedError",
  { storyId: Schema.String, sigHash: Schema.String },
) {}

export const StoryTicketInvalidReasonSchema = Schema.Literal(
  "malformed",
  "version",
  "signature",
  "claims",
  "expired",
);

export type StoryTicketInvalidReason = typeof StoryTicketInvalidReasonSchema.Type;

export class StoryTicketInvalidError extends Schema.TaggedError<StoryTicketInvalidError>()(
  "StoryTicketInvalidError",
  { reason: StoryTicketInvalidReasonSchema },
) {}

export const StoryFragmentInvalidReasonSchema = Schema.Literal(
  "empty",
  "invalidJson",
  "invalidStructure",
);

export type StoryFragmentInvalidReason = typeof StoryFragmentInvalidReasonSchema.Type;

export class StoryFragmentInvalid extends Schema.TaggedError<StoryFragmentInvalid>()(
  "StoryFragmentInvalid",
  { reason: StoryFragmentInvalidReasonSchema },
) {}

export interface FlushView {
  readonly signatureHash: string;
  readonly gates: ReadonlyArray<StoryGate>;
  readonly epoch: number;
  readonly state: Uint8Array;
  readonly base: Node;
  readonly lensVersion: number;
  readonly lastActiveAt: Date;
}

export interface FlushTitle {
  readonly emoji: string | null;
  readonly title: string;
  readonly source: ConversationChangeSource;
}

export interface FlushMemberEdit {
  readonly memberId: string;
  readonly at: Date;
}

export type FlushBlockOrigin = Data.TaggedEnum<{
  AgentCreated: {
    readonly blockId: string;
    readonly writeId: string;
    readonly requestedByMemberId: string | null;
    readonly at: number;
  };
  AgentUpdated: {
    readonly blockId: string;
    readonly writeId: string;
    readonly requestedByMemberId: string | null;
    readonly at: number;
  };
  PersonCreated: { readonly blockId: string; readonly at: number };
  PersonUpdated: { readonly blockId: string; readonly at: number };
  Removed: { readonly blockId: string; readonly at: number };
  Copied: {
    readonly blockId: string;
    readonly fromStoryId: string;
    readonly writeId: string;
    readonly at: number;
  };
  Editors: {
    readonly blockId: string;
    readonly memberIds: ReadonlyArray<string>;
    readonly createdByMemberId: string | null;
  };
}>;

export const FlushBlockOrigin = Data.taggedEnum<FlushBlockOrigin>();

export interface StoredBlockOrigin {
  readonly createdByKind: StoryActorKind;
  readonly createdByMemberId: string | null;
  readonly createdByAgentWriteId: string | null;
  readonly owner: StoryBlockOwner;
  readonly requestedByMemberId: string | null;
  readonly humanAuthored: boolean;
  readonly lastHumanEditAt: Date | null;
  readonly lastHumanEditorIds: ReadonlyArray<string>;
  readonly lastAgentEditAt: Date | null;
  readonly lastAgentWriteId: string | null;
}

export interface CopiedBlockOrigin {
  readonly blockId: string;
  readonly origin: StoredBlockOrigin;
}

export const StoryCitationRefKindSchema = Schema.Literal(
  "chatMessage",
  "dmMessage",
  "conversation",
  "agentChat",
  "agentMessage",
  "call",
  "decision",
  "codingSession",
);

export type StoryCitationRefKind = typeof StoryCitationRefKindSchema.Type;

export interface StoryCitationRef {
  readonly refKind: StoryCitationRefKind;
  readonly refId: string;
}

export interface StoryCitationChange {
  readonly blockId: string;
  readonly refs: ReadonlyArray<StoryCitationRef>;
}

export interface StoryAppliedWrite {
  readonly writeId: string;
  readonly results: ReadonlyArray<StoryOpResult>;
}

export interface FlushOptions {
  readonly storyId: string;
  readonly token: number;
  readonly coreUpdates: ReadonlyArray<Uint8Array>;
  readonly memberIds: ReadonlyArray<string>;
  readonly appliedWrites: ReadonlyArray<StoryAppliedWrite>;
  readonly views: ReadonlyArray<FlushView>;
  readonly gates: Option.Option<ReadonlyArray<StoryGate>>;
  readonly blockOrigins: ReadonlyArray<FlushBlockOrigin>;
  readonly citations: ReadonlyArray<StoryCitationChange>;
  readonly title: Option.Option<FlushTitle>;
  readonly lastMemberEdit: Option.Option<FlushMemberEdit>;
  readonly seal: boolean;
}

export interface StoryWalEntry {
  readonly id: string;
  readonly update: Uint8Array;
  readonly at: number;
}
