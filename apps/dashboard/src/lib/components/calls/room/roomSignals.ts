import type {
  CallAgenda,
  CallChatMessage,
  CallChatReactionChange,
  CallDoIt,
  CallEcho,
  CallHeadline,
  CallListenerState,
  CallLiveItem,
  CallMoment,
  CallOffRecord,
  CallTopics,
  CallTrackVoices,
  CallTranscriptLine,
  CallVoice,
} from "$lib/components/calls/types";
import type { CallDisconnectReason, CallSystemNotice } from "./types";
import {
  CALL_AGENDA_TOPIC,
  CALL_DO_IT_TOPIC,
  CALL_ECHO_TOPIC,
  CALL_HEADLINE_TOPIC,
  CALL_ITEM_TOPIC,
  CALL_LISTENER_TOPIC,
  CALL_MOMENT_TOPIC,
  CALL_RECORD_TOPIC,
  CALL_SPEAKER_TOPIC,
  CALL_TOPICS_TOPIC,
  CALL_TRANSCRIPT_SEGMENT_TOPIC,
  CallAgendaWire,
  CallChatCustomEmoji,
  CallChatReactionAction,
  CallChatReactionSummary,
  CallDoItWire,
  CallEchoWire,
  CallHeadlineWire,
  CallListenerWire,
  CallLiveItemWire,
  CallMomentWire,
  CallRecordWire,
  CallSpeakerWire,
  CallTopicsWire,
  CallTranscriptSegmentWire,
} from "@reintersect/effect/schema";
import { JsonContentSchema } from "@reintersect/tiptap/isomorphic/validators";
import { Option, Schema } from "effect";
import { wrapApollo } from "$lib/utils";

export const CHAT_TOPIC = "call.chat";

export const CHAT_REACTION_TOPIC = "call.chat.reaction";

export const SYSTEM_TOPIC = "call.system";

export {
  CALL_AGENDA_TOPIC as AGENDA_TOPIC,
  CALL_DO_IT_TOPIC as DO_IT_TOPIC,
  CALL_ECHO_TOPIC as ECHO_TOPIC,
  CALL_HEADLINE_TOPIC as HEADLINE_TOPIC,
  CALL_ITEM_TOPIC as ITEM_TOPIC,
  CALL_LISTENER_TOPIC as LISTENER_TOPIC,
  CALL_MOMENT_TOPIC as MOMENT_TOPIC,
  CALL_RECORD_TOPIC as RECORD_TOPIC,
  CALL_SPEAKER_TOPIC as SPEAKER_TOPIC,
  CALL_TOPICS_TOPIC as TOPICS_TOPIC,
  CALL_TRANSCRIPT_SEGMENT_TOPIC as TRANSCRIPT_TOPIC,
};

export const CallChatWireMessage = Schema.Struct({
  id: Schema.String,
  participantId: Schema.String,
  kind: Schema.Literal("member", "guest", "agent", "external"),
  memberId: Schema.NullOr(Schema.String),
  name: Schema.String,
  workspaceName: Schema.optional(Schema.String),
  image: Schema.NullOr(Schema.String),
  imageTransformedAt: Schema.NullOr(Schema.Number),
  body: Schema.parseJson(JsonContentSchema),
  createdAt: Schema.Date,
  reactions: Schema.Array(CallChatReactionSummary),
  customEmoji: Schema.Array(CallChatCustomEmoji),
});

const CallChatReactionPayload = Schema.Struct({
  messageId: Schema.String,
  identity: Schema.String,
  emoji: Schema.String,
  action: CallChatReactionAction,
  customEmoji: Schema.Array(CallChatCustomEmoji),
});

export const toChatMessage = ({
  createdAt,
  image,
  ...message
}: typeof CallChatWireMessage.Type): CallChatMessage => ({
  ...message,
  image: wrapApollo(image) ?? null,
  createdAt: createdAt.getTime(),
});

export const toCallEcho = ({ observedAt, ...echo }: CallEchoWire): CallEcho => ({
  ...echo,
  observedAt: observedAt.getTime(),
});

export const toCallAgenda = ({ builtAt, items }: CallAgendaWire): CallAgenda => ({
  builtAt: builtAt.getTime(),
  items: items.map(({ coveredAt, ...item }) => ({
    ...item,
    coveredAt: coveredAt === null ? null : coveredAt.getTime(),
  })),
});

export const toCallDoIt = ({ startedAt, finishedAt, ...doIt }: CallDoItWire): CallDoIt => ({
  ...doIt,
  startedAt: startedAt.getTime(),
  finishedAt: finishedAt === null ? null : finishedAt.getTime(),
});

export const toCallLiveItem = ({
  reachesAt,
  createdAt,
  ...item
}: CallLiveItemWire): CallLiveItem => ({
  ...item,
  reachesAt: reachesAt === null ? null : reachesAt.getTime(),
  createdAt: createdAt.getTime(),
});

export const toCallTopics = ({ revision, topics }: CallTopicsWire): CallTopics => ({
  revision,
  topics,
});

const CallSystemPayload = Schema.Struct({
  kind: Schema.Literal("capWarning"),
  minutes: Schema.Number,
});

const decodeChat = Schema.decodeUnknownOption(Schema.parseJson(CallChatWireMessage));

const decodeReaction = Schema.decodeUnknownOption(Schema.parseJson(CallChatReactionPayload));

const decodeSystem = Schema.decodeUnknownOption(Schema.parseJson(CallSystemPayload));

const decodeSegment = Schema.decodeUnknownOption(Schema.parseJson(CallTranscriptSegmentWire));

const decodeEcho = Schema.decodeUnknownOption(Schema.parseJson(CallEchoWire));

const decodeListener = Schema.decodeUnknownOption(Schema.parseJson(CallListenerWire));

const decodeMoment = Schema.decodeUnknownOption(Schema.parseJson(CallMomentWire));

const decodeHeadline = Schema.decodeUnknownOption(Schema.parseJson(CallHeadlineWire));

const decodeAgenda = Schema.decodeUnknownOption(Schema.parseJson(CallAgendaWire));

const decodeDoIt = Schema.decodeUnknownOption(Schema.parseJson(CallDoItWire));

const decodeRecord = Schema.decodeUnknownOption(Schema.parseJson(CallRecordWire));

const decodeItem = Schema.decodeUnknownOption(Schema.parseJson(CallLiveItemWire));

const decodeTopics = Schema.decodeUnknownOption(Schema.parseJson(CallTopicsWire));

const decodeSpeaker = Schema.decodeUnknownOption(Schema.parseJson(CallSpeakerWire));

const textDecoder = new TextDecoder();

export const decodeChatPayload = (payload: Uint8Array) =>
  Option.getOrNull(Option.map(decodeChat(textDecoder.decode(payload)), toChatMessage));

export const decodeChatReactionPayload = (payload: Uint8Array): CallChatReactionChange | null =>
  Option.getOrNull(decodeReaction(textDecoder.decode(payload)));

export const decodeSystemPayload = (payload: Uint8Array): CallSystemNotice | null =>
  Option.getOrNull(decodeSystem(textDecoder.decode(payload)));

export const decodeTranscriptSegmentPayload = (payload: Uint8Array): CallTranscriptLine | null =>
  Option.getOrNull(decodeSegment(textDecoder.decode(payload)));

export const decodeEchoPayload = (payload: Uint8Array) =>
  Option.getOrNull(Option.map(decodeEcho(textDecoder.decode(payload)), toCallEcho));

export const decodeListenerPayload = (payload: Uint8Array): CallListenerState | null =>
  Option.getOrNull(Option.map(decodeListener(textDecoder.decode(payload)), ({ state }) => state));

export const decodeListenerVoicesPayload = (
  payload: Uint8Array,
): readonly CallTrackVoices[] | null =>
  Option.getOrNull(
    Option.flatMap(decodeListener(textDecoder.decode(payload)), ({ voices }) =>
      Option.fromNullable(voices),
    ),
  );

export const decodeSpeakerPayload = (payload: Uint8Array): CallVoice | null =>
  Option.getOrNull(decodeSpeaker(textDecoder.decode(payload)));

export const decodeMomentPayload = (payload: Uint8Array): CallMoment | null =>
  Option.getOrNull(decodeMoment(textDecoder.decode(payload)));

export const decodeHeadlinePayload = (payload: Uint8Array): CallHeadline | null =>
  Option.getOrNull(decodeHeadline(textDecoder.decode(payload)));

export const decodeAgendaPayload = (payload: Uint8Array) =>
  Option.getOrNull(Option.map(decodeAgenda(textDecoder.decode(payload)), toCallAgenda));

export const decodeDoItPayload = (payload: Uint8Array) =>
  Option.getOrNull(Option.map(decodeDoIt(textDecoder.decode(payload)), toCallDoIt));

export const decodeRecordPayload = (payload: Uint8Array) =>
  Option.map(
    decodeRecord(textDecoder.decode(payload)),
    ({ offRecord, since, byName }): CallOffRecord | null =>
      offRecord ? { since: since ?? Date.now(), byName } : null,
  );

export const decodeItemPayload = (payload: Uint8Array) =>
  Option.getOrNull(Option.map(decodeItem(textDecoder.decode(payload)), toCallLiveItem));

export const decodeTopicsPayload = (payload: Uint8Array) =>
  Option.getOrNull(Option.map(decodeTopics(textDecoder.decode(payload)), toCallTopics));

const DISCONNECT_REASONS = new Map<number, CallDisconnectReason>([
  [1, "left"],
  [2, "duplicate_identity"],
  [3, "connection_lost"],
  [4, "removed"],
  [5, "ended"],
  [6, "connection_lost"],
  [7, "connection_lost"],
  [8, "connection_lost"],
  [9, "connection_lost"],
  [10, "ended"],
  [14, "connection_lost"],
  [15, "connection_lost"],
]);

export const toCallDisconnectReason = (reason: number | undefined) =>
  (reason === undefined ? undefined : DISCONNECT_REASONS.get(reason)) ?? "unknown";

const isUnauthorized = Schema.is(Schema.Struct({ status: Schema.Literal(401, 403) }));

export const connectFailureReason = (error: unknown): CallDisconnectReason =>
  isUnauthorized(error) ? "token" : "connection_lost";
