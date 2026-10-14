import { Schema } from "effect";

export const ImportedCircleKindSchema = Schema.Literal("chat", "posts");

export const ChannelKindSourceSchema = Schema.Literal(
  "provider",
  "metadata",
  "shape",
  "name",
  "model",
  "fallback",
);

export const ChannelShapeSchema = Schema.Struct({
  sampledMessages: Schema.Number,
  topLevelMessages: Schema.Number,
  topLevelAuthors: Schema.Number,
  topAuthorsShare: Schema.Number,
  people: Schema.Number,
  replyOnlyPeople: Schema.Number,
  exchangeShare: Schema.Number,
  medianTopLevelChars: Schema.Number,
  threadReplies: Schema.Number,
});

export const ChannelKindEvidenceSchema = Schema.Struct({
  postingRestricted: Schema.NullOr(Schema.Boolean),
  shape: Schema.NullOr(ChannelShapeSchema),
});

export const ChannelKindAnswersSchema = Schema.Struct({
  answers: Schema.Array(
    Schema.Struct({
      handle: Schema.String.annotations({ description: "The channel handle from the input" }),
      kind: ImportedCircleKindSchema.annotations({
        description:
          "posts when a few people publish and everyone else reads or replies under them, chat when people talk back and forth",
      }),
    }),
  ),
});

export type ChannelKindAnswers = typeof ChannelKindAnswersSchema.Type;
