import { Schema } from "effect";
import { ChatMessageSchema } from "./message.ts";
import {
  IdSchema,
  IsoTimestampSchema,
  ReferenceKeySchema,
  ShortTextSchema,
  TextSchema,
} from "./primitives.ts";

export const StatusPhaseSchema = Schema.Literal(
  "discussing",
  "waiting",
  "agreed",
  "decided",
  "doing",
  "done",
  "quiet",
);

export const STATUS_SET_LABEL_MAX_LENGTH = 200;

export const StatusSetSchema = Schema.Struct({
  statuses: Schema.NonEmptyArray(
    Schema.Struct({
      id: IdSchema,
      label: Schema.String.pipe(
        Schema.nonEmptyString(),
        Schema.maxLength(STATUS_SET_LABEL_MAX_LENGTH),
      ),
      phase: StatusPhaseSchema,
    }),
  ),
});

export const ConversationCardSchema = Schema.Struct({
  id: IdSchema,
  title: TextSchema,
  line: TextSchema,
  status: IdSchema,
  explicit: Schema.Boolean,
  participants: Schema.Array(
    Schema.Struct({
      id: IdSchema,
      messageCount: Schema.Int.pipe(Schema.nonNegative()),
      lastAt: IsoTimestampSchema,
    }),
  ),
  openQuestions: Schema.Array(
    Schema.Struct({
      messageId: IdSchema,
      askedBy: IdSchema,
      addressedTo: Schema.Array(IdSchema),
    }),
  ),
  waitingOn: Schema.Array(IdSchema),
  references: Schema.Array(ReferenceKeySchema),
  lastMessages: Schema.Array(ChatMessageSchema).pipe(Schema.maxItems(3)),
  messageCount: Schema.Int.pipe(Schema.nonNegative()),
  lastActivityAt: IsoTimestampSchema,
  createdAt: Schema.optionalWith(IsoTimestampSchema, { exact: true }),
});

export const ConversationEventSchema = Schema.Union(
  Schema.Struct({
    kind: Schema.Literal("agentRun"),
    state: Schema.Literal("started", "succeeded", "failed"),
    at: IsoTimestampSchema,
    runId: IdSchema,
    title: ShortTextSchema,
  }),
  Schema.Struct({
    kind: Schema.Literal("call"),
    state: Schema.Literal("started", "ended"),
    at: IsoTimestampSchema,
    callId: IdSchema,
  }),
  Schema.Struct({
    kind: Schema.Literal("pullRequest"),
    state: Schema.Literal("open", "merged", "closed"),
    at: IsoTimestampSchema,
    reference: ReferenceKeySchema,
  }),
  Schema.Struct({
    kind: Schema.Literal("linear"),
    state: Schema.Literal("in_progress", "done", "canceled"),
    at: IsoTimestampSchema,
    reference: ReferenceKeySchema,
  }),
  Schema.Struct({
    kind: Schema.Literal("decision"),
    state: Schema.Literal("published"),
    at: IsoTimestampSchema,
    decisionId: IdSchema,
    title: ShortTextSchema,
  }),
);

export type StatusPhase = typeof StatusPhaseSchema.Type;
export type StatusSet = typeof StatusSetSchema.Type;
export type ConversationCard = typeof ConversationCardSchema.Type;
export type ConversationEvent = typeof ConversationEventSchema.Type;
