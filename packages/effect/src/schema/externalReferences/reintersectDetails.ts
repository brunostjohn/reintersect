import { Schema } from "effect";
import { StoryPhaseSchema } from "#schema/stories";
import { ExternalReferenceDisplayFields } from "./common";
import { ReintersectReferenceIdSchema } from "./reintersect";

const ReintersectBoundedText = Schema.String.pipe(Schema.maxLength(512));

const ReintersectLongText = Schema.String.pipe(Schema.maxLength(4000));

const ReintersectEmoji = Schema.String.pipe(Schema.maxLength(64));

const ReintersectCount = Schema.Number.pipe(Schema.finite(), Schema.int(), Schema.nonNegative());

const ReintersectDetailsBaseFields = {
  provider: Schema.Literal("reintersect"),
  ...ExternalReferenceDisplayFields,
};

export const ReintersectRestrictedReferenceDetails = Schema.Struct({
  ...ReintersectDetailsBaseFields,
  kind: Schema.Literal("post", "message", "decision", "agent", "call", "story", "person", "circle"),
  access: Schema.Literal("restricted"),
});

export const ReintersectPostReferenceDetails = Schema.Struct({
  ...ReintersectDetailsBaseFields,
  kind: Schema.Literal("post"),
  access: Schema.Literal("full"),
  circleId: ReintersectReferenceIdSchema,
  circleName: ReintersectBoundedText,
  circleSlug: ReintersectBoundedText,
  circleEmoji: Schema.NullOr(Schema.String.pipe(Schema.maxLength(64))),
  authorMemberId: Schema.NullOr(ReintersectReferenceIdSchema),
  authorName: Schema.NullOr(ReintersectBoundedText),
  replyCount: ReintersectCount,
  createdAt: Schema.String,
  lastActivityAt: Schema.NullOr(Schema.String),
  decision: Schema.NullOr(
    Schema.Struct({
      decisionId: ReintersectReferenceIdSchema,
      title: ReintersectBoundedText,
      decidedAt: Schema.optional(Schema.NullOr(Schema.String)),
    }),
  ),
});

export const ReintersectMessageReferenceDetails = Schema.Struct({
  ...ReintersectDetailsBaseFields,
  kind: Schema.Literal("message"),
  access: Schema.Literal("full"),
  circleId: ReintersectReferenceIdSchema,
  circleName: ReintersectBoundedText,
  circleSlug: ReintersectBoundedText,
  circleEmoji: Schema.NullOr(Schema.String.pipe(Schema.maxLength(64))),
  authorMemberId: Schema.NullOr(ReintersectReferenceIdSchema),
  authorName: Schema.NullOr(ReintersectBoundedText),
  createdAt: Schema.String,
});

export const ReintersectDecisionReferenceDetails = Schema.Struct({
  ...ReintersectDetailsBaseFields,
  kind: Schema.Literal("decision"),
  access: Schema.Literal("full"),
  postId: ReintersectReferenceIdSchema,
  circleId: ReintersectReferenceIdSchema,
  status: Schema.Literal("current", "superseded"),
  outcome: Schema.NullOr(Schema.String.pipe(Schema.maxLength(4000))),
  ownerMemberIds: Schema.Array(ReintersectReferenceIdSchema).pipe(Schema.maxItems(50)),
  ownerNames: Schema.Array(ReintersectBoundedText).pipe(Schema.maxItems(50)),
  resolvedByName: Schema.NullOr(ReintersectBoundedText),
  decidedAt: Schema.String,
});

export const ReintersectAgentReferenceDetails = Schema.Struct({
  ...ReintersectDetailsBaseFields,
  kind: Schema.Literal("agent"),
  access: Schema.Literal("full"),
  summary: Schema.NullOr(Schema.String.pipe(Schema.maxLength(4000))),
  lastActivityAt: Schema.NullOr(Schema.String),
  ownerMemberId: ReintersectReferenceIdSchema,
  messageCount: ReintersectCount,
});

export const ReintersectCallReferenceDetails = Schema.Struct({
  ...ReintersectDetailsBaseFields,
  kind: Schema.Literal("call"),
  access: Schema.Literal("full"),
  postId: ReintersectReferenceIdSchema,
  circleId: ReintersectReferenceIdSchema,
});

export const ReintersectStoryReferenceDetails = Schema.Struct({
  ...ReintersectDetailsBaseFields,
  kind: Schema.Literal("story"),
  access: Schema.Literal("full"),
  emoji: Schema.NullOr(ReintersectEmoji),
  phase: StoryPhaseSchema,
  whereStands: Schema.NullOr(ReintersectLongText),
  lastActivityAt: Schema.String,
  dismissed: Schema.Boolean,
  archived: Schema.Boolean,
});

export const ReintersectPersonReferenceDetails = Schema.Struct({
  ...ReintersectDetailsBaseFields,
  kind: Schema.Literal("person"),
  access: Schema.Literal("full"),
  memberId: ReintersectReferenceIdSchema,
  subtitle: Schema.NullOr(ReintersectBoundedText),
});

export const ReintersectCircleReferenceDetails = Schema.Struct({
  ...ReintersectDetailsBaseFields,
  kind: Schema.Literal("circle"),
  access: Schema.Literal("full"),
  circleId: ReintersectReferenceIdSchema,
  circleSlug: ReintersectBoundedText,
  circleEmoji: Schema.NullOr(ReintersectEmoji),
  visibility: Schema.Literal("public", "private"),
  external: Schema.Boolean,
});

export const ReintersectReferenceDetails = Schema.Union(
  ReintersectPostReferenceDetails,
  ReintersectMessageReferenceDetails,
  ReintersectDecisionReferenceDetails,
  ReintersectAgentReferenceDetails,
  ReintersectCallReferenceDetails,
  ReintersectStoryReferenceDetails,
  ReintersectPersonReferenceDetails,
  ReintersectCircleReferenceDetails,
  ReintersectRestrictedReferenceDetails,
);

export type ReintersectReferenceDetails = typeof ReintersectReferenceDetails.Type;
