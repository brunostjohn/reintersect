import { Array, HashSet, Schema } from "effect";
import { CandidateCardsSchema, newConversationKey } from "./candidates.ts";
import { StatusSetSchema } from "./card.ts";
import { ChatMessageSchema } from "./message.ts";
import { ConfidenceSchema, IdSchema, PeopleSchema, ShortTextSchema } from "./primitives.ts";

const NEW_KEY = /^[A-Za-z0-9_-]{1,40}$/;

export const LINK_TARGETS_MAX = 8;

export const TARGET_CONTEXT_MAX = 3;

export const ActSchema = Schema.Literal(
  "question",
  "answer",
  "proposal",
  "agreement",
  "disagreement",
  "acknowledgement",
  "commitment",
  "completion",
  "status_update",
  "request",
  "smalltalk",
  "other",
);

export const PlacementTargetSchema = Schema.Struct({
  message: ChatMessageSchema,
  context: Schema.Array(ChatMessageSchema).pipe(Schema.maxItems(TARGET_CONTEXT_MAX)),
});

const TargetsSchema = Schema.NonEmptyArray(PlacementTargetSchema).pipe(
  Schema.maxItems(LINK_TARGETS_MAX),
);

export const ActInputSchema = Schema.Struct({ targets: TargetsSchema, people: PeopleSchema });

export const ActResultSchema = Schema.Struct({
  messageId: IdSchema,
  acts: Schema.NonEmptyArray(ActSchema),
  addressedTo: Schema.Array(IdSchema),
  confidence: ConfidenceSchema,
});

export const ActOutputSchema = Schema.Struct({ results: Schema.Array(ActResultSchema) });

export const LinkInputSchema = Schema.Struct({
  targets: TargetsSchema,
  cards: CandidateCardsSchema,
  people: PeopleSchema,
  statuses: Schema.optionalWith(StatusSetSchema, { exact: true }),
});

export const LinkScoreSchema = Schema.Struct({
  candidate: IdSchema,
  score: ConfidenceSchema,
});

export const LinkResultSchema = Schema.Struct({
  messageId: IdSchema,
  scores: Schema.Array(LinkScoreSchema),
});

export const LinkOutputSchema = Schema.Struct({ results: Schema.Array(LinkResultSchema) });

export const NewConversationKeySchema = Schema.String.pipe(Schema.pattern(NEW_KEY));

export const AssignInputSchema = Schema.Struct({
  cards: CandidateCardsSchema,
  stream: Schema.Array(ChatMessageSchema).pipe(Schema.maxItems(40)),
  targetIds: Schema.NonEmptyArray(IdSchema).pipe(Schema.maxItems(10)),
  lookahead: Schema.Array(ChatMessageSchema).pipe(Schema.maxItems(20)),
});

export const AssignOutputSchema = Schema.Struct({
  assignments: Schema.Array(
    Schema.Struct({
      messageId: IdSchema,
      conversation: IdSchema,
      confidence: ConfidenceSchema,
    }),
  ),
  newConversations: Schema.Array(
    Schema.Struct({ key: NewConversationKeySchema, titleHint: ShortTextSchema }),
  ),
}).pipe(
  Schema.filter(({ assignments, newConversations }) => {
    const keys = Array.map(newConversations, ({ key }) => key);
    const declared = HashSet.fromIterable(keys);
    const referenced = Array.filterMap(assignments, ({ conversation }) =>
      newConversationKey(conversation),
    );
    const undeclared = Array.filter(referenced, (key) => !HashSet.has(declared, key));

    if (HashSet.size(declared) !== keys.length) return "newConversations keys must be unique";
    if (Array.isNonEmptyReadonlyArray(undeclared)) {
      return `new:${Array.headNonEmpty(undeclared)} has no newConversations entry`;
    }

    return true;
  }),
);

export type Act = typeof ActSchema.Type;
export type PlacementTarget = typeof PlacementTargetSchema.Type;
export type ActInput = typeof ActInputSchema.Type;
export type ActResult = typeof ActResultSchema.Type;
export type ActOutput = typeof ActOutputSchema.Type;
export type LinkInput = typeof LinkInputSchema.Type;
export type LinkScore = typeof LinkScoreSchema.Type;
export type LinkResult = typeof LinkResultSchema.Type;
export type LinkOutput = typeof LinkOutputSchema.Type;
export type AssignInput = typeof AssignInputSchema.Type;
export type AssignOutput = typeof AssignOutputSchema.Type;
