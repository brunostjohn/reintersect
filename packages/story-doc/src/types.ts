import type { StoryGate } from "@reintersect/effect/schema";
import type { Node, Schema as ProseMirrorSchema } from "@tiptap/pm/model";
import type { Mapping, StepMap } from "@tiptap/pm/transform";
import type { ApplyWriteOptions, StoryOpResult, StoryStreams, StoryWriteRequest } from "#ops/index";
import { type Option, Schema } from "effect";
import { NormalizeRejectionReasonSchema } from "./normalize.ts";

export interface Signature {
  readonly gates: ReadonlySet<StoryGate>;
  readonly sigHash: string;
}

export type AnchorKind = "block" | "inline";

export interface AnchorEntry {
  readonly id: string;
  readonly kind: AnchorKind;
  readonly viewPos: number;
  readonly coreFrom: number;
  readonly coreTo: number;
  readonly regionKey: string;
}

export interface Projection {
  readonly doc: Node;
  readonly anchors: ReadonlyMap<string, AnchorEntry>;
  readonly expansion: StepMap;
  readonly collapse: StepMap;
}

export type AnchorIdFn = (regionKey: string) => string;

export interface CheckViewSafeOptions {
  readonly schema: ProseMirrorSchema;
  readonly signature: Signature;
}

export interface ProjectOptions extends CheckViewSafeOptions {
  readonly anchorId: AnchorIdFn;
}

export interface CollectedAnchor {
  readonly id: string | null;
  readonly kind: AnchorKind;
  readonly pos: number;
}

export const LeakViolationReasonSchema = Schema.Literal(
  "invalidStructure",
  "unknownType",
  "foreignGate",
  "anchorAttrs",
  "duplicateAnchor",
  "anchorMismatch",
);

export type LeakViolationReason = typeof LeakViolationReasonSchema.Type;

export class LeakViolation extends Schema.TaggedError<LeakViolation>()("LeakViolation", {
  reason: LeakViolationReasonSchema,
}) {}

export const GuardDropReasonSchema = Schema.Literal(
  "gateRemoved",
  "gateChanged",
  "foreignGate",
  "gateInTitle",
  "idChanged",
  "protectedInserted",
  "regionChanged",
  "unsupportedStep",
  "duplicateBlock",
  "hiddenChanged",
  "gateWidened",
);

export type GuardDropReason = typeof GuardDropReasonSchema.Type;

export const GuardDropSchema = Schema.Struct({ reason: GuardDropReasonSchema });

export type GuardDrop = typeof GuardDropSchema.Type;

export interface GuardStepOptions {
  readonly signature: Signature;
  readonly doc: Node;
  readonly schema: ProseMirrorSchema;
}

export interface RebaseTrial {
  readonly before: Node;
  readonly doc: Node;
  readonly mapping: Mapping;
}

export type RebaseCheck = (trial: RebaseTrial) => Option.Option<GuardDrop>;

export const ViewFoldRejectionReasonSchema = Schema.Literal(
  "hiddenChanged",
  "gateWidened",
  "duplicateBlock",
  "tooLarge",
);

export type ViewFoldRejectionReason = typeof ViewFoldRejectionReasonSchema.Type;

export const ViewFoldStatusSchema = Schema.Union(
  Schema.TaggedStruct("folded", {
    dropped: Schema.NonNegativeInt,
    exact: Schema.Boolean,
    drops: Schema.Array(GuardDropSchema),
  }),
  Schema.TaggedStruct("rejected", { reason: ViewFoldRejectionReasonSchema }),
  Schema.TaggedStruct("invalid", { reason: NormalizeRejectionReasonSchema }),
  Schema.TaggedStruct("stale", {}),
);

export type ViewFoldStatus = typeof ViewFoldStatusSchema.Type;

export interface FoldViewInput {
  readonly signature: Signature;
  readonly base: Node;
  readonly next: Node;
  readonly projection: Projection;
  readonly projectedFrom: Node;
}

export interface PendingWrite extends Pick<ApplyWriteOptions, "passGateCovers" | "absorbSource"> {
  readonly request: StoryWriteRequest;
}

export interface FoldOptions
  extends Pick<ApplyWriteOptions, "schema" | "isProtected" | "newBlockId" | "now" | "streams"> {
  readonly core: Node;
  readonly views: ReadonlyArray<FoldViewInput>;
  readonly writes: ReadonlyArray<PendingWrite>;
}

export interface FoldResult {
  readonly core: Node;
  readonly changed: boolean;
  readonly views: ReadonlyMap<string, ViewFoldStatus>;
  readonly writes: ReadonlyMap<string, ReadonlyArray<StoryOpResult>>;
  readonly streams: StoryStreams;
}
