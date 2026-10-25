import type { CardTaskOutcome } from "#circleChat/cards/types";
import {
  IdSchema,
  IsoTimestampSchema,
  PeopleSchema,
  SettledInputSchema,
  StatusExternalWaitSchema,
  StatusInputSchema,
  StatusOutputSchema,
} from "@reintersect/chat-structuring/contract";
import {
  ConversationChangeSourceSchema,
  ConversationPhaseSchema,
} from "@reintersect/effect/schema/circleChat";
import { Schema } from "effect";
import { SettledAskInputSchema } from "#circleChat/cards/log";
import { SettledAnswerSchema } from "#circleChat/prompts/cards";
import { SERVICE_TIERS } from "#circleChat/route/types";
import { SETTLED_LABEL_CLASSES, STATUS_LABEL_PHASES } from "#evals/structuring/replay/types";

const CARD_TASK_OUTCOMES = [
  "applied",
  "logged",
  "skipped_person",
  "stale",
  "failed",
  "unavailable",
  "overridden",
] as const satisfies ReadonlyArray<CardTaskOutcome>;

const CardStateSchema = Schema.Struct({
  titleText: Schema.String,
  titleSource: ConversationChangeSourceSchema,
  phase: ConversationPhaseSchema,
  phaseSource: ConversationChangeSourceSchema,
  phaseChangedAtMs: Schema.Number,
  circleStatusId: Schema.NullOr(IdSchema),
  revision: Schema.Number,
  agreedMessageId: Schema.NullOr(IdSchema),
  agreedAtMs: Schema.NullOr(Schema.Number),
  lastMessageAtMs: Schema.Number,
  createdAtMs: Schema.Number,
  decided: Schema.Boolean,
  waitingOn: Schema.Array(IdSchema),
  waitingOnRoom: Schema.Boolean,
});

const TimedReactionSchema = Schema.Struct({
  messageId: IdSchema,
  emoji: Schema.String,
  actorId: IdSchema,
  atMs: Schema.Number,
});

const AgreementClearSchema = Schema.Struct({ atMs: Schema.Number, evidenceAtMs: Schema.Number });

const STRICT_INPUT = { parseOptions: { onExcessProperty: "error" } } as const;

const sharedInputFields = {
  people: PeopleSchema,
  state: CardStateSchema,
  timedReactions: Schema.Array(TimedReactionSchema),
  serviceTier: Schema.optionalWith(Schema.Literal(...SERVICE_TIERS), { exact: true }),
};

export const SettledLoggedInputSchema = Schema.Struct({
  ...SettledInputSchema.fields,
  ...sharedInputFields,
  agreementCleared: Schema.NullOr(AgreementClearSchema),
  ask: SettledAskInputSchema.fields.ask,
}).annotations(STRICT_INPUT);

const LoggedExternalWaitSchema = Schema.Struct({
  ...StatusExternalWaitSchema.fields,
  id: IdSchema,
  personId: IdSchema,
  sinceMs: Schema.Number,
});

export const StatusLoggedInputSchema = Schema.Struct({
  ...StatusInputSchema.fields,
  ...sharedInputFields,
  externalWaits: Schema.optionalWith(Schema.Array(LoggedExternalWaitSchema), { exact: true }),
  closingReplyIds: Schema.optionalWith(Schema.Array(IdSchema), { exact: true }),
}).annotations(STRICT_INPUT);

const loggedRowFields = {
  id: IdSchema,
  createdAt: IsoTimestampSchema,
  promptVersion: Schema.String,
  outcome: Schema.Literal(...CARD_TASK_OUTCOMES),
  fallbackReason: Schema.NullOr(Schema.String),
};

export const SettledLoggedRowSchema = Schema.Struct({
  ...loggedRowFields,
  task: Schema.Literal("settled"),
  input: SettledLoggedInputSchema,
  output: Schema.NullOr(
    Schema.Struct({
      agreed: Schema.optionalWith(Schema.Boolean, { exact: true }),
    }),
  ),
});

export const StatusLoggedRowSchema = Schema.Struct({
  ...loggedRowFields,
  task: Schema.Literal("status"),
  input: StatusLoggedInputSchema,
  output: Schema.NullOr(StatusOutputSchema),
});

export type SettledLoggedRow = typeof SettledLoggedRowSchema.Type;

export type StatusLoggedRow = typeof StatusLoggedRowSchema.Type;

export type SettledLoggedInput = typeof SettledLoggedInputSchema.Type;

export type StatusLoggedInput = typeof StatusLoggedInputSchema.Type;

const LabelIdsSchema = Schema.optionalWith(Schema.NullOr(Schema.Array(IdSchema)), {
  default: () => null,
});

export const SettledLabelSchema = Schema.Struct({
  id: IdSchema,
  agreed: Schema.Boolean,
  postId: Schema.optionalWith(IdSchema, { exact: true }),
  class: Schema.optionalWith(Schema.NullOr(Schema.Literal(...SETTLED_LABEL_CLASSES)), {
    default: () => null,
  }),
  hard: Schema.optionalWith(Schema.Boolean, { default: () => false }),
  proposalIds: LabelIdsSchema,
  acceptIds: LabelIdsSchema,
  alternateIds: Schema.optionalWith(Schema.NullOr(Schema.Array(Schema.Array(IdSchema))), {
    default: () => null,
  }),
});

export type SettledLabel = typeof SettledLabelSchema.Type;

export const StatusLabelSchema = Schema.Struct({
  id: IdSchema,
  phase: Schema.Literal(...STATUS_LABEL_PHASES),
  waitingOn: Schema.optionalWith(Schema.Array(IdSchema), { default: () => [] }),
});

export const IdOnlySchema = Schema.Struct({ id: IdSchema });

export const ReusedSettledRowSchema = Schema.Struct({
  id: IdSchema,
  answer: Schema.Union(
    Schema.Struct({ _tag: Schema.Literal("NotAsked", "Failed") }),
    Schema.Struct({
      _tag: Schema.Literal("Answered"),
      first: Schema.NullOr(SettledAnswerSchema),
      firstProblems: Schema.Array(Schema.String),
      last: Schema.NullOr(SettledAnswerSchema),
      problems: Schema.Array(Schema.String),
      repaired: Schema.Boolean,
      valid: Schema.Boolean,
      costUsd: Schema.NullOr(Schema.Number),
      latencyMs: Schema.Number,
      fallbackReason: Schema.NullOr(Schema.String),
    }),
  ),
});
