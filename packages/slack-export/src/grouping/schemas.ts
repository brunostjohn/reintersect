import { Schema } from "effect";

export const CircleKindSchema = Schema.Literal("team", "topic", "project", "location", "social");

export const ChannelKindSchema = Schema.Literal("team", "project", "feed", "social");

export const NamedCircleSchema = Schema.Struct({
  communityId: Schema.Int.annotations({ description: "The community id from the input" }),
  name: Schema.String.annotations({ description: "Circle name in plain words, at most 3 words" }),
  emoji: Schema.String.annotations({ description: "One emoji that fits the circle" }),
  description: Schema.String.annotations({
    description: "What this circle is for, at most 20 words",
  }),
  kind: CircleKindSchema,
  coherent: Schema.Boolean.annotations({
    description: "False when the channels share no clear purpose",
  }),
});

export const CircleNamingSchema = Schema.Struct({
  circles: Schema.Array(NamedCircleSchema),
});

export type CircleNamingOutput = typeof CircleNamingSchema.Type;

export const CircleReviewSchema = Schema.Struct({
  merges: Schema.Array(
    Schema.Struct({
      keep: Schema.Int.annotations({ description: "Community id that survives the merge" }),
      absorb: Schema.Int.annotations({ description: "Community id folded into keep" }),
    }),
  ),
  renames: Schema.Array(
    Schema.Struct({
      communityId: Schema.Int,
      name: Schema.String.annotations({ description: "A clearer, distinct name, at most 3 words" }),
    }),
  ),
});

export type CircleReviewOutput = typeof CircleReviewSchema.Type;

export const LlmEscalationSchema = Schema.Struct({
  answers: Schema.Array(
    Schema.Struct({
      handle: Schema.String.annotations({ description: "The channel handle from the input" }),
      circle: Schema.String.annotations({
        description: "The handle of the circle that fits best",
      }),
      kind: ChannelKindSchema,
      confident: Schema.Boolean,
      important: Schema.Boolean.annotations({
        description: "True when the name and purpose clearly describe an important ongoing space",
      }),
    }),
  ),
});

export type LlmEscalationOutput = typeof LlmEscalationSchema.Type;

export const EscalationAnswerSchema = Schema.Struct({
  slackChannelId: Schema.String,
  circleKey: Schema.OptionFromNullOr(Schema.String),
  circleConfidence: Schema.Number,
  kind: ChannelKindSchema,
  kindConfidence: Schema.Number,
  important: Schema.Number,
});

export const DraftMapSchema = Schema.Struct({
  channelIds: Schema.Array(Schema.String),
  communities: Schema.Array(Schema.Array(Schema.Int)),
  edges: Schema.Array(Schema.Tuple(Schema.Int, Schema.Int, Schema.Number)),
  embeddingModel: Schema.NullOr(Schema.String),
  resolution: Schema.Number,
});

export const DraftNamingSchema = Schema.Struct({
  circles: Schema.Array(NamedCircleSchema),
  review: CircleReviewSchema,
  model: Schema.String,
  costUsd: Schema.NullOr(Schema.Number),
});

export const DraftEscalationSchema = Schema.Struct({
  classifier: Schema.Literal("jev", "llm"),
  answers: Schema.Array(EscalationAnswerSchema),
  costUsd: Schema.NullOr(Schema.Number),
});

export const SlackCircleProposalDraftSchema = Schema.Struct({
  version: Schema.Literal(1),
  request: Schema.Int,
  map: Schema.optional(DraftMapSchema),
  naming: Schema.optional(DraftNamingSchema),
  escalation: Schema.optional(DraftEscalationSchema),
});

export type SlackCircleProposalDraft = typeof SlackCircleProposalDraftSchema.Type;

export type SlackCircleProposalDraftEncoded = typeof SlackCircleProposalDraftSchema.Encoded;
