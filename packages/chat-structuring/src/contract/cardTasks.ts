import { Schema } from "effect";
import { ConversationCardSchema, ConversationEventSchema, StatusSetSchema } from "./card.ts";
import { ChatMessageSchema } from "./message.ts";
import {
  ConfidenceSchema,
  DisplayNameSchema,
  IdSchema,
  ShortTextSchema,
  TextSchema,
} from "./primitives.ts";

export const TITLE_MAX_LENGTH = 60;

export const LINE_MAX_LENGTH = 90;

export const TitleInputSchema = Schema.Struct({
  card: ConversationCardSchema,
  messages: Schema.NonEmptyArray(ChatMessageSchema),
});

export const TitleOutputSchema = Schema.Struct({
  title: Schema.String.pipe(
    Schema.nonEmptyString(),
    Schema.maxLength(TITLE_MAX_LENGTH),
    Schema.filter((value) => !value.trimEnd().endsWith(".") || "no trailing period"),
  ),
});

export const LineInputSchema = Schema.Struct({
  card: ConversationCardSchema,
  messages: Schema.NonEmptyArray(ChatMessageSchema),
  events: Schema.Array(ConversationEventSchema),
});

export const LineOutputSchema = Schema.Struct({
  line: Schema.String.pipe(Schema.nonEmptyString(), Schema.maxLength(LINE_MAX_LENGTH)),
  show: Schema.Boolean,
});

export const StatusExternalWaitSchema = Schema.Struct({
  handle: IdSchema,
  name: DisplayNameSchema,
  why: TextSchema,
});

export const StatusInputSchema = Schema.Struct({
  card: ConversationCardSchema,
  messages: Schema.NonEmptyArray(ChatMessageSchema),
  events: Schema.Array(ConversationEventSchema),
  statusSet: StatusSetSchema,
  externalWaits: Schema.optionalWith(Schema.Array(StatusExternalWaitSchema), { exact: true }),
});

export const StatusRelaySchema = Schema.Struct({
  wait: IdSchema,
  messageId: IdSchema,
});

export const StatusOutputSchema = Schema.Struct({
  statusId: IdSchema,
  waitingOn: Schema.Array(IdSchema),
  waitingOnRoom: Schema.Boolean,
  evidenceMessageIds: Schema.Array(IdSchema),
  confidence: ConfidenceSchema,
  relayed: Schema.optionalWith(Schema.Array(StatusRelaySchema), { exact: true }),
});

export const SettledInputSchema = Schema.Struct({
  card: ConversationCardSchema,
  messages: Schema.NonEmptyArray(ChatMessageSchema),
});

export const SETTLED_PROPOSAL_KINDS = [
  "plan",
  "choice",
  "priority",
  "defer",
  "way_of_working",
  "principle",
  "logistics",
  "task_request",
  "status_update",
  "answer",
  "opinion",
  "joke",
] as const;

export const SettledProposalKindSchema = Schema.Literal(...SETTLED_PROPOSAL_KINDS);

export type SettledProposalKind = typeof SettledProposalKindSchema.Type;

export const COMMITTING_PROPOSAL_KINDS: ReadonlyArray<SettledProposalKind> = [
  "plan",
  "choice",
  "priority",
  "defer",
  "way_of_working",
];

export const SETTLED_PROPOSALS_MAX = 3;

export const SettledProposalSchema = Schema.Struct({
  proposalId: IdSchema,
  kind: SettledProposalKindSchema,
  commits: Schema.Boolean,
  acceptanceIds: Schema.Array(IdSchema),
  objectionIds: Schema.Array(IdSchema),
  statement: ShortTextSchema,
});

export const SettledOutputSchema = Schema.Struct({
  proposals: Schema.Array(SettledProposalSchema),
});

export type TitleInput = typeof TitleInputSchema.Type;
export type TitleOutput = typeof TitleOutputSchema.Type;
export type LineInput = typeof LineInputSchema.Type;
export type LineOutput = typeof LineOutputSchema.Type;
export type StatusExternalWait = typeof StatusExternalWaitSchema.Type;
export type StatusInput = typeof StatusInputSchema.Type;
export type StatusRelay = typeof StatusRelaySchema.Type;
export type StatusOutput = typeof StatusOutputSchema.Type;
export type SettledInput = typeof SettledInputSchema.Type;
export type SettledProposal = typeof SettledProposalSchema.Type;
export type SettledOutput = typeof SettledOutputSchema.Type;
