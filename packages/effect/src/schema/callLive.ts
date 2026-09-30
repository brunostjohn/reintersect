import { Schema } from "effect";

export const CALL_TRANSCRIPT_SEGMENT_TOPIC = "call.transcript.segment";
export const CALL_ECHO_TOPIC = "call.echo";
export const CALL_LISTENER_TOPIC = "call.listener";
export const CALL_MOMENT_TOPIC = "call.moment";
export const CALL_HEADLINE_TOPIC = "call.headline";
export const CALL_AGENDA_TOPIC = "call.agenda";
export const CALL_DO_IT_TOPIC = "call.doit";
export const CALL_RECORD_TOPIC = "call.record";
export const CALL_ITEM_TOPIC = "call.item";
export const CALL_TOPICS_TOPIC = "call.topics";
export const CALL_AWAY_UNTIL_ATTRIBUTE = "away_until";

export const CallTranscriptSegmentWire = Schema.Struct({
  id: Schema.String,
  seq: Schema.Int,
  participantIdentity: Schema.String,
  name: Schema.String,
  startMs: Schema.Int,
  endMs: Schema.Int,
  text: Schema.String,
  final: Schema.Boolean,
});

export type CallTranscriptSegmentWire = typeof CallTranscriptSegmentWire.Type;

export const CallEchoKind = Schema.Literal(
  "decision",
  "commitment",
  "pastCall",
  "kept",
  "missing",
  "guest",
  "request",
  "figure",
  "consistency",
);

export type CallEchoKind = typeof CallEchoKind.Type;

export const CallEchoAction = Schema.Literal("askToJoin", "doIt");

export type CallEchoAction = typeof CallEchoAction.Type;

export const CallEchoWire = Schema.Struct({
  id: Schema.String,
  kind: CallEchoKind,
  text: Schema.String,
  quote: Schema.NullOr(Schema.String),
  permalink: Schema.NullOr(Schema.String),
  observedAt: Schema.Date,
  sourceLabel: Schema.NullOr(Schema.String),
  memberId: Schema.NullOr(Schema.String),
  action: Schema.NullOr(CallEchoAction),
  atMs: Schema.NullOr(Schema.Number),
});

export type CallEchoWire = typeof CallEchoWire.Type;

export type CallEchoWireEncoded = typeof CallEchoWire.Encoded;

export const CallListenerState = Schema.Literal("listening", "paused", "down");

export type CallListenerState = typeof CallListenerState.Type;

export const CallListenerWire = Schema.Struct({ state: CallListenerState });

export type CallListenerWire = typeof CallListenerWire.Type;

export const CallMomentKind = Schema.Literal("agreement", "promise", "mention", "note", "request");

export type CallMomentKind = typeof CallMomentKind.Type;

export const CallMomentWire = Schema.Struct({
  id: Schema.String,
  kind: CallMomentKind,
  atMs: Schema.Number,
  seq: Schema.Number,
  participantIdentity: Schema.String,
  name: Schema.String,
  text: Schema.String,
  mentionedMemberId: Schema.NullOr(Schema.String),
});

export type CallMomentWire = typeof CallMomentWire.Type;

export const CallHeadlineWire = Schema.Struct({ text: Schema.String, atMs: Schema.Number });

export type CallHeadlineWire = typeof CallHeadlineWire.Type;

export const CallAgendaItemKind = Schema.Literal("question", "promise", "point");

export type CallAgendaItemKind = typeof CallAgendaItemKind.Type;

export const CallAgendaItemWire = Schema.Struct({
  id: Schema.String,
  kind: CallAgendaItemKind,
  text: Schema.String,
  sourceLabel: Schema.String,
  permalink: Schema.NullOr(Schema.String),
  memberId: Schema.NullOr(Schema.String),
  coveredAt: Schema.NullOr(Schema.Date),
  coveredQuote: Schema.NullOr(Schema.String),
  coveredSeq: Schema.NullOr(Schema.Int),
});

export type CallAgendaItemWire = typeof CallAgendaItemWire.Type;

export const CallAgendaWire = Schema.Struct({
  builtAt: Schema.Date,
  items: Schema.Array(CallAgendaItemWire),
});

export type CallAgendaWire = typeof CallAgendaWire.Type;

export type CallAgendaWireEncoded = typeof CallAgendaWire.Encoded;

export const CallDoItState = Schema.Literal("running", "done", "failed");

export type CallDoItState = typeof CallDoItState.Type;

export const CallDoItWire = Schema.Struct({
  echoId: Schema.String,
  memberId: Schema.String,
  name: Schema.String,
  conversationId: Schema.String,
  task: Schema.String,
  state: CallDoItState,
  summary: Schema.NullOr(Schema.String),
  startedAt: Schema.Date,
  finishedAt: Schema.NullOr(Schema.Date),
});

export type CallDoItWire = typeof CallDoItWire.Type;

export type CallDoItWireEncoded = typeof CallDoItWire.Encoded;

export const CallRecordWire = Schema.Struct({
  offRecord: Schema.Boolean,
  since: Schema.NullOr(Schema.Number),
  byName: Schema.NullOr(Schema.String),
});

export type CallRecordWire = typeof CallRecordWire.Type;

export const CallLiveItemKind = Schema.Literal("note", "action", "ask", "agreement");

export type CallLiveItemKind = typeof CallLiveItemKind.Type;

export const CallLiveItemStatus = Schema.Literal("open", "dismissed");

export type CallLiveItemStatus = typeof CallLiveItemStatus.Type;

export const CallLiveItemWire = Schema.Struct({
  id: Schema.String,
  kind: CallLiveItemKind,
  status: CallLiveItemStatus,
  text: Schema.String,
  quote: Schema.String,
  seq: Schema.Int,
  atMs: Schema.Number,
  speakerIdentity: Schema.String,
  speakerName: Schema.String,
  ownerParticipantId: Schema.NullOr(Schema.String),
  ownerIdentity: Schema.NullOr(Schema.String),
  ownerName: Schema.NullOr(Schema.String),
  ownerMemberId: Schema.NullOr(Schema.String),
  addresseeMemberId: Schema.NullOr(Schema.String),
  addresseeName: Schema.NullOr(Schema.String),
  reachesAt: Schema.NullOr(Schema.Date),
  createdAt: Schema.Date,
});

export type CallLiveItemWire = typeof CallLiveItemWire.Type;

export type CallLiveItemWireEncoded = typeof CallLiveItemWire.Encoded;

export const CallTopicsWire = Schema.Struct({
  revision: Schema.Int,
  topics: Schema.Array(Schema.String),
  atMs: Schema.Number,
});

export type CallTopicsWire = typeof CallTopicsWire.Type;

export const CallLiveSchema = Schema.Struct({
  listener: CallListenerState,
  offRecordSince: Schema.NullOr(Schema.Number),
  echoes: Schema.Array(CallEchoWire),
  headline: Schema.NullOr(CallHeadlineWire),
  moments: Schema.Array(CallMomentWire),
  agenda: Schema.NullOr(CallAgendaWire),
  doIts: Schema.Array(CallDoItWire),
  items: Schema.Array(CallLiveItemWire),
  topics: Schema.NullOr(CallTopicsWire),
});

export type CallLive = typeof CallLiveSchema.Type;

export type CallLiveEncoded = typeof CallLiveSchema.Encoded;
