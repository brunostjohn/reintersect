import type {
  CallChatText,
  CallMessage,
  CallTranscriptRow,
  CallTurnMessage,
  CallTurnMessagesOptions,
} from "#jobs/meilisearch/callTranscriptDocuments";
import { groupTranscriptSegments } from "@reintersect/calls";
import { PrismaService } from "@reintersect/database";
import { externalDisplayName } from "@reintersect/effect/calls";
import { getCallRecapPermalink } from "@reintersect/effect/schema";
import {
  CurrentUser,
  callChatDocumentId,
  callTurnDocumentId,
  callTurnSegmentSeq,
} from "@reintersect/effect/services";
import { callChatMessageId } from "@reintersect/effect/types";
import { appUrl, userDisplayName } from "@reintersect/effect/utils";
import { Array, Effect, HashMap, Match, Option, Order, pipe, String } from "effect";
import { messageWindow } from "#ai/tools/conversationAccess";
import { withSafeToolFailure } from "#ai/tools/lib";
import { readableCallChat } from "#calls/chatText";
import { safeMessageText } from "#jobs/meilisearch/agentMessageText";
import {
  CALL_TRANSCRIPT_SELECT,
  callDocumentTitle,
  callTimelineOriginMs,
  circleCallTranscriptRow,
  INDEXABLE_CALL_WHERE,
  loadSummarisedTranscript,
} from "#jobs/meilisearch/callTranscriptDocuments";
import { activeCircleWhere } from "#services/reintersectSearch/access";

const GUEST_NAME = "Guest";

type CallParticipantRow = CallTranscriptRow["participants"][number];

const participantAuthor = (participant: CallParticipantRow) =>
  Match.value(participant.kind).pipe(
    Match.when("agent", () => ({ role: "agent" as const, authorName: null })),
    Match.when("guest", () => ({
      role: "person" as const,
      authorName: participant.guestName?.trim() || GUEST_NAME,
    })),
    Match.when("external", () => ({
      role: "person" as const,
      authorName: externalDisplayName({
        name: participant.guestName?.trim() || GUEST_NAME,
        workspaceName: participant.actor?.externalWorkspaceName ?? null,
      }),
    })),
    Match.when("member", () => ({
      role: "person" as const,
      authorName: userDisplayName(participant.member?.user, "") || null,
    })),
    Match.exhaustive,
  );

const callTurnMessages = ({ call, segments }: CallTurnMessagesOptions) => {
  const originMs = callTimelineOriginMs(call);

  return Array.filterMap(groupTranscriptSegments(segments), (turn) =>
    pipe(
      safeMessageText(Array.map(turn.segments, ({ text }) => text).join(" ")),
      Option.liftPredicate(String.isNonEmpty),
      Option.map((text): CallTurnMessage => {
        const firstSeq = Array.headNonEmpty(turn.segments).seq;

        return {
          at: new Date(originMs + turn.startMs),
          documentId: callTurnDocumentId({ callId: call.id, firstSeq }),
          firstSeq,
          participantId: turn.participantId,
          text,
        };
      }),
    ),
  );
};

const callChatMessage = (message: CallChatText) =>
  pipe(
    message.text,
    Option.liftPredicate(String.isNonEmpty),
    Option.map(
      (text): CallMessage => ({
        at: message.createdAt,
        documentId: callChatDocumentId(message.id),
        participantId: message.participantId,
        text,
      }),
    ),
  );

const byMessageTime = Order.combine(
  Order.mapInput(Order.Date, ({ at }: CallMessage) => at),
  Order.mapInput(Order.string, ({ documentId }: CallMessage) => documentId),
);

const wholeMessageId = (documentId: string) =>
  Option.match(callChatMessageId(documentId), {
    onNone: () => documentId,
    onSome: callChatDocumentId,
  });

const aroundIndexOf = (messages: ReadonlyArray<CallMessage>, aroundMessageId: string) => {
  const wholeId = wholeMessageId(aroundMessageId);

  return pipe(
    Array.findFirstIndex(messages, ({ documentId }) => documentId === wholeId),
    Option.orElse(() =>
      Option.flatMap(callTurnSegmentSeq(aroundMessageId), (seq) =>
        Array.findLastIndex(messages, ({ documentId }) =>
          Option.exists(callTurnSegmentSeq(documentId), (firstSeq) => firstSeq <= seq),
        ),
      ),
    ),
  );
};

export interface CallWindowOptions {
  readonly aroundMessageId?: string;
  readonly conversationId: string;
  readonly limit: number;
}

export const callWindow = Effect.fn("ai.ReadConversation.callWindow")(function* ({
  aroundMessageId,
  conversationId,
  limit,
}: CallWindowOptions) {
  const user = yield* CurrentUser;
  const db = yield* PrismaService;

  const found = yield* withSafeToolFailure(
    db.call.findFirst({
      where: {
        ...INDEXABLE_CALL_WHERE,
        id: conversationId,
        organizationId: user.orgId,
        team: activeCircleWhere(user),
      },
      select: CALL_TRANSCRIPT_SELECT,
    }),
  ).pipe(Effect.map(Option.fromNullable), Effect.map(Option.flatMap(circleCallTranscriptRow)));

  if (Option.isNone(found)) return Option.none();

  const call = found.value;
  const transcript = yield* withSafeToolFailure(loadSummarisedTranscript(call));
  const chat = yield* readableCallChat(call.chatMessages);
  const title = yield* callDocumentTitle(call);

  const turns = Option.match(transcript, {
    onNone: () => Array.empty<CallMessage>(),
    onSome: ({ segments }) => callTurnMessages({ call, segments }),
  });
  const messages = Array.sort([...turns, ...Array.filterMap(chat, callChatMessage)], byMessageTime);
  const { end, hasEarlier, hasLater, start } = messageWindow({
    aroundIndex: Option.flatMap(Option.fromNullable(aroundMessageId), (id) =>
      aroundIndexOf(messages, id),
    ),
    limit,
    total: messages.length,
  });
  const authors = HashMap.fromIterable(
    Array.map(call.participants, (participant) => [participant.id, participant] as const),
  );

  return Option.some({
    conversationId: call.id,
    kind: "call" as const,
    title,
    permalink: getCallRecapPermalink({
      origin: appUrl,
      callId: call.id,
      postId: call.postId,
      teamSlug: call.team.slug,
    }),
    messages: Array.map(messages.slice(start, end), (message) => ({
      messageId: message.documentId,
      ...Option.match(HashMap.get(authors, message.participantId), {
        onNone: () => ({ role: "person" as const, authorName: null }),
        onSome: participantAuthor,
      }),
      createdAt: message.at,
      text: message.text,
    })),
    hasEarlier,
    hasLater,
  });
});
