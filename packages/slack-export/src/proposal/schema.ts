import { Schema } from "effect";

export const SlackChannelSkipReasonSchema = Schema.Literal(
  "archived",
  "empty",
  "botFeed",
  "private",
).annotations({
  description:
    "Why the channel is skipped: archived, empty or botFeed for automated feeds. Private channels are never skipped for being private",
});

export type SlackChannelSkipReason = typeof SlackChannelSkipReasonSchema.Type;

export const SlackCircleProposalGroupSchema = Schema.Struct({
  name: Schema.String.annotations({
    description: "Circle name in plain words, at most 60 characters",
  }),
  emoji: Schema.String.annotations({ description: "One emoji that fits the circle" }),
  channelIds: Schema.NonEmptyArray(
    Schema.String.annotations({ description: "A Slack channel id from the input" }),
  ).annotations({ description: "The Slack channels this circle brings together" }),
  reason: Schema.String.annotations({
    description: "One short sentence on why these channels belong together, at most 200 characters",
  }),
}).annotations({ description: "One proposed circle" });

export const SlackCircleProposalSkipSchema = Schema.Struct({
  channelId: Schema.String.annotations({ description: "A Slack channel id from the input" }),
  reason: SlackChannelSkipReasonSchema,
}).annotations({ description: "One channel that should not become a circle" });

export const SlackCircleProposalFoldSchema = Schema.Struct({
  channelId: Schema.String.annotations({ description: "A Slack channel id from the input" }),
  into: Schema.String.annotations({
    description: 'The name of one proposed circle this conversation lives in, or "General"',
  }),
  reason: Schema.String.annotations({
    description: "One short sentence on why this channel folds there, at most 200 characters",
  }),
}).annotations({ description: "One ephemeral channel that becomes a single conversation" });

export const SlackCircleProposalSchema = Schema.Struct({
  groups: Schema.Array(SlackCircleProposalGroupSchema).annotations({
    description: "Proposed circles",
  }),
  folds: Schema.Array(SlackCircleProposalFoldSchema).annotations({
    description:
      "Ephemeral channels such as incidents, sevs, outages, war rooms, postmortems, launches, short projects and RFCs. Each becomes one conversation inside the circle it belongs to instead of a circle of its own",
  }),
  skipped: Schema.Array(SlackCircleProposalSkipSchema).annotations({
    description: "Channels to leave behind",
  }),
});

export type SlackCircleProposal = typeof SlackCircleProposalSchema.Type;
