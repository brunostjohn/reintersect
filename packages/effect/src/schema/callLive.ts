import { Duration, Schema } from "effect";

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
export const CALL_SPEAKER_TOPIC = "call.speaker";
export const CALL_AWAY_UNTIL_ATTRIBUTE = "away_until";
export const CALL_ROOM_ATTRIBUTE = "reintersect.room";
export const CALL_PRECONNECT_SAMPLE_RATE = 16_000;
export const CALL_PRECONNECT_MAX_MS = 30_000;
export const CALL_PRECONNECT_MAX_BYTES =
  (CALL_PRECONNECT_MAX_MS / 1000) * CALL_PRECONNECT_SAMPLE_RATE * 2;
export const CALL_PRECONNECT_RTT_MAX_MS = 1000;
export const CALL_PRECONNECT_TTL = Duration.minutes(2);

const CALL_PRECONNECT_KEY_PREFIX = "reintersect::calls::live";

export interface CallPreconnectKeyOptions {
  readonly callId: string;
  readonly identity: string;
}

export const callPreconnectMarkerKey = ({ callId, identity }: CallPreconnectKeyOptions) =>
  `${CALL_PRECONNECT_KEY_PREFIX}::{${callId}}::preconnect::${identity}::marker`;

export const callPreconnectAudioKey = ({ callId, identity }: CallPreconnectKeyOptions) =>
  `${CALL_PRECONNECT_KEY_PREFIX}::{${callId}}::preconnect::${identity}::audio`;

export const CallPreconnectCapture = Schema.Struct({
  durationMs: Schema.Int.pipe(Schema.between(0, CALL_PRECONNECT_MAX_MS)),
  rttMs: Schema.Int.pipe(Schema.between(0, CALL_PRECONNECT_RTT_MAX_MS)),
});

export type CallPreconnectCapture = typeof CallPreconnectCapture.Type;

export const CallPreconnectMarker = Schema.Struct({
  startedAt: Schema.Int,
  capture: Schema.NullOr(CallPreconnectCapture),
});

export type CallPreconnectMarker = typeof CallPreconnectMarker.Type;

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

export const CallTrackMode = Schema.Literal("single", "multi");

export type CallTrackMode = typeof CallTrackMode.Type;

export const CallVoiceTrackWire = Schema.Struct({
  deviceIdentity: Schema.String,
  mode: CallTrackMode,
});

export type CallVoiceTrackWire = typeof CallVoiceTrackWire.Type;

export const CallListenerWire = Schema.Struct({
  state: CallListenerState,
  voices: Schema.optional(Schema.Array(CallVoiceTrackWire)),
  evalCapture: Schema.optional(Schema.Boolean),
});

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

export const CallVoiceResolution = Schema.Literal(
  "pending",
  "auto",
  "confirmed",
  "labeled",
  "unknown",
);

export type CallVoiceResolution = typeof CallVoiceResolution.Type;

export const CallSpeakerSuggestionWire = Schema.Struct({
  personId: Schema.String,
  name: Schema.String,
});

export const CallSpeakerWire = Schema.Struct({
  deviceIdentity: Schema.String,
  voiceIdentity: Schema.String,
  index: Schema.Int,
  personId: Schema.NullOr(Schema.String),
  memberId: Schema.NullOr(Schema.String),
  name: Schema.NullOr(Schema.String),
  resolution: CallVoiceResolution,
  confidence: Schema.NullOr(Schema.Number),
  suggestion: Schema.NullOr(CallSpeakerSuggestionWire),
});

export type CallSpeakerWire = typeof CallSpeakerWire.Type;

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
  voices: Schema.optional(Schema.Array(CallVoiceTrackWire)),
  speakers: Schema.optional(Schema.Array(CallSpeakerWire)),
  evalCapture: Schema.optional(Schema.Boolean),
});

export type CallLive = typeof CallLiveSchema.Type;

export type CallLiveEncoded = typeof CallLiveSchema.Encoded;
