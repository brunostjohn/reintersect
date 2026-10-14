import type { CallRingOutcome, MemberChatMessageKind } from "@reintersect/database/zero";
import type { JSONContent } from "@tiptap/core";
import type { TrayFileSource } from "$lib/components/circleChat/rowContent";
import type { CallSource, MemberSource } from "$lib/components/circleChat/rowSources";
import type {
  ChatAuthor,
  ChatCallState,
  ChatMessageRow,
  ChatRow,
  ChatSystemEvent,
  ChatSystemRow,
  InlineReplyTarget,
} from "$lib/components/circleChat/types";
import type {
  DirectAgentReactionSource,
  MemberReactionActorSource,
} from "$lib/components/reactions/reactionActors";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { plainTextFromContent, UPLOAD_NODE_TYPES } from "@reintersect/tiptap/isomorphic";
import {
  DmCallSystemDataSchema,
  DmMoveLinkSystemDataSchema,
  DmSystemDataSchema,
} from "@reintersect/zero/mutations";
import { Array, Match, Option, Order, Predicate, pipe, Schema } from "effect";
import {
  contentText,
  isGifContent,
  messageContent,
  trayItems,
  uploadOrder,
} from "$lib/components/circleChat/rowContent";
import { chatAuthor, memberAuthor } from "$lib/components/circleChat/rowLabels";
import { callHeadline } from "$lib/components/circleChat/rows";
import { groupDirectReactions } from "$lib/components/reactions/reactionActors";

export interface DmReplySource {
  readonly id: string;
  readonly kind?: MemberChatMessageKind;
  readonly content: unknown;
  readonly fromMemberId: string;
  readonly fromMember?: MemberSource | null | undefined;
}

export interface DmCallSource
  extends Pick<
    CallSource,
    "status" | "startedAt" | "durationSeconds" | "liveHeadline" | "summary"
  > {
  readonly ringOutcome: CallRingOutcome | null;
}

export interface DmMessageSource {
  readonly id: string;
  readonly kind: MemberChatMessageKind;
  readonly content: unknown;
  readonly createdAt: number;
  readonly updatedAt: number;
  readonly editedAt: number | null;
  readonly fromMemberId: string;
  readonly toMemberId: string;
  readonly fromMember?: MemberSource | null | undefined;
  readonly toMember?: MemberSource | null | undefined;
  readonly callId: string | null;
  readonly systemData: unknown;
  readonly call?: DmCallSource | null | undefined;
  readonly replyToMessageId: string | null;
  readonly replyToMessage?: DmReplySource | null | undefined;
  readonly attachments: ReadonlyArray<TrayFileSource>;
  readonly reactions: ReadonlyArray<MemberReactionActorSource>;
  readonly agentReactions?: ReadonlyArray<DirectAgentReactionSource> | undefined;
}

export interface DmRowContext {
  readonly viewerId: string;
}

const decodeCallData = Schema.decodeUnknownOption(DmCallSystemDataSchema);

const decodeMoveRequestData = Schema.decodeUnknownOption(DmSystemDataSchema);

const decodeMoveLinkData = Schema.decodeUnknownOption(DmMoveLinkSystemDataSchema);

const UPLOAD_TYPES: ReadonlySet<string> = new Set(UPLOAD_NODE_TYPES);

const isLinkedUpload = (node: JSONContent, linked: ReadonlySet<string>) =>
  UPLOAD_TYPES.has(node.type ?? "") &&
  pipe(
    Option.fromNullable(node.attrs?.id),
    Option.filter(Predicate.isString),
    Option.exists((id) => linked.has(id)),
  );

const withoutLinkedUploads = (node: JSONContent, linked: ReadonlySet<string>): JSONContent =>
  node.content === undefined
    ? node
    : {
        ...node,
        content: Array.filterMap(node.content, (child) =>
          isLinkedUpload(child, linked)
            ? Option.none()
            : Option.some(withoutLinkedUploads(child, linked)),
        ),
      };

interface DmAuthorOptions {
  readonly kind?: MemberChatMessageKind;
  readonly fromMemberId: string;
  readonly fromMember?: MemberSource | null | undefined;
  readonly viewerId: string;
}

const dmAuthor = ({ kind, fromMemberId, fromMember, viewerId }: DmAuthorOptions): ChatAuthor =>
  kind === "agent"
    ? chatAuthor({
        actor: { id: CIRCLE_AGENT_ACTOR_ID, kind: "agent" },
        fallbackId: CIRCLE_AGENT_ACTOR_ID,
        viewerId,
      })
    : memberAuthor(fromMember, { memberId: fromMemberId, viewerId });

const dmReplyTarget = (message: DmMessageSource, viewerId: string) =>
  pipe(
    Option.fromNullable(message.replyToMessageId),
    Option.map((messageId) =>
      Option.match(Option.fromNullable(message.replyToMessage), {
        onNone: (): InlineReplyTarget => ({ kind: "unavailable", messageId }),
        onSome: (reply): InlineReplyTarget => ({
          kind: "message",
          messageId,
          streamEntryId: reply.id,
          author: dmAuthor({ ...reply, viewerId }),
          snippet: contentText(reply.content),
          attachmentCount: uploadOrder(messageContent(reply.content)).length,
        }),
      }),
    ),
    Option.getOrNull,
  );

export const dmMessageRow = (
  message: DmMessageSource,
  { viewerId }: DmRowContext,
): ChatMessageRow => {
  const content = messageContent(message.content);
  const body = withoutLinkedUploads(
    content,
    new Set(Array.map(message.attachments, ({ id }) => id)),
  );

  return {
    kind: "message",
    entryId: message.id,
    messageId: message.id,
    createdAt: message.createdAt,
    updatedAt: message.updatedAt,
    editedAt: message.editedAt,
    author: dmAuthor({ ...message, viewerId }),
    content: body,
    sourceContent: content,
    plainText: plainTextFromContent(body),
    isGif: isGifContent(content),
    replyTo: dmReplyTarget(message, viewerId),
    attachments: trayItems({ attachments: message.attachments, content }),
    reactions: groupDirectReactions(message),
    filing: { kind: "direct" },
    conversation: null,
    proactive: null,
    hint: null,
    run: null,
  };
};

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
  pipe(
    Match.value(message.kind).pipe(
      Match.when("call", () => callEvent(message, viewerId)),
      Match.when("system", () => moveRequestEvent(message, viewerId)),
      Match.when("moveLink", () => moveLinkEvent(message)),
      Match.orElse(() => Option.none<ChatSystemEvent>()),
    ),
    Option.getOrElse((): ChatSystemEvent => ({ kind: "unsupported", messageKind: message.kind })),
  );

const dmSystemRow = (message: DmMessageSource, { viewerId }: DmRowContext): ChatSystemRow => ({
  kind: "system",
  entryId: message.id,
  messageId: message.id,
  createdAt: message.createdAt,
  author: dmAuthor({ ...message, viewerId }),
  event: systemEvent(message, viewerId),
  conversation: null,
});

export const isMemberMessage = ({ author }: ChatMessageRow) => author.identity.kind === "member";

const MESSAGE_KINDS: ReadonlySet<MemberChatMessageKind> = new Set(["message", "agent"]);

export const dmChatRow = (message: DmMessageSource, context: DmRowContext): ChatRow =>
  MESSAGE_KINDS.has(message.kind) ? dmMessageRow(message, context) : dmSystemRow(message, context);

const chronological = Order.combine(
  Order.mapInput(Order.number, ({ createdAt }: DmMessageSource) => createdAt),
  Order.mapInput(Order.string, ({ id }: DmMessageSource) => id),
);

export const dmChatRows = (messages: ReadonlyArray<DmMessageSource>, context: DmRowContext) =>
  Array.map(Array.sort(messages, chronological), (message) => dmChatRow(message, context));
