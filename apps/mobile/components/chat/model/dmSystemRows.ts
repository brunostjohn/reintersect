import type { DmCallSource, DmMessageSource, DmRowContext } from "./dmSources";
import type { ChatCallState, ChatSystemEvent, ChatSystemRow } from "./types";
import {
  DmCallSystemDataSchema,
  DmMoveLinkSystemDataSchema,
  DmSystemDataSchema,
} from "@reintersect/zero/mutations";
import { Match, Option, pipe, Schema } from "effect";
import { dmAuthor } from "./dmSources";
import { memberAuthor } from "./rowLabels";
import { callHeadline } from "./rows";

const decodeCallData = Schema.decodeUnknownOption(DmCallSystemDataSchema);

const decodeMoveRequestData = Schema.decodeUnknownOption(DmSystemDataSchema);

const decodeMoveLinkData = Schema.decodeUnknownOption(DmMoveLinkSystemDataSchema);

const callState = (call: DmCallSource): ChatCallState => ({
  status: call.status,
  ringOutcome: call.ringOutcome,
  startedAt: call.startedAt,
  durationSeconds: call.durationSeconds,
  headline: callHeadline(call),
});

const partnerOf = (message: DmMessageSource, viewerId: string) =>
  message.fromMemberId === viewerId ? message.toMemberId : message.fromMemberId;

const callEvent = (message: DmMessageSource, viewerId: string) =>
  pipe(
    Option.all({
      callId: Option.fromNullable(message.callId),
      data: decodeCallData(message.systemData),
    }),
    Option.map(
      ({ callId, data }): ChatSystemEvent => ({
        kind: "call",
        callId,
        phase: data.phase,
        partnerMemberId: partnerOf(message, viewerId),
        call: pipe(Option.fromNullable(message.call), Option.map(callState), Option.getOrNull),
      }),
    ),
  );

const moveRequestEvent = (message: DmMessageSource, viewerId: string) =>
  Option.map(
    decodeMoveRequestData(message.systemData),
    ({ moveRequestId, teamId, messageCount }): ChatSystemEvent => ({
      kind: "moveRequest",
      moveRequestId,
      teamId,
      messageCount,
      counterpart: memberAuthor(message.toMember, { memberId: message.toMemberId, viewerId }),
    }),
  );

const moveLinkEvent = (message: DmMessageSource) =>
  Option.map(
    decodeMoveLinkData(message.systemData),
    ({ moveRequestId, teamId, postId, messageCount }): ChatSystemEvent => ({
      kind: "moveLink",
      moveRequestId,
      teamId,
      postId,
      messageCount,
    }),
  );

const systemEvent = (message: DmMessageSource, viewerId: string): ChatSystemEvent =>
  Match.value(message.kind).pipe(
    Match.when("call", () => callEvent(message, viewerId)),
    Match.when("system", () => moveRequestEvent(message, viewerId)),
    Match.when("moveLink", () => moveLinkEvent(message)),
    Match.orElse(() => Option.none<ChatSystemEvent>()),
    Option.getOrElse((): ChatSystemEvent => ({ kind: "unsupported", messageKind: message.kind })),
  );

export const dmSystemRow = (
  message: DmMessageSource,
  { viewerId }: DmRowContext,
): ChatSystemRow => ({
  kind: "system",
  entryId: message.id,
  messageId: message.id,
  createdAt: message.createdAt,
  author: dmAuthor({ ...message, viewerId }),
  event: systemEvent(message, viewerId),
  conversation: null,
});
