import type { CallRingOutcome, MemberChatMessageKind } from "@reintersect/database/zero";
import type { JSONContent } from "@tiptap/core";
import type { InvokedBySource } from "$lib/components/circleChat/apps/invocations/invokedBy";
import type { TrayFileSource } from "$lib/components/circleChat/rowContent";
import type { CallSource, MemberSource } from "$lib/components/circleChat/rowSources";
import type { VoiceMemoSource } from "$lib/components/circleChat/tray/types";
import type {
  ChatAuthor,
  ChatCallState,
  ChatMessageRow,
  ChatRow,
  ChatSystemEvent,
  ChatSystemRow,
  InlineReplyTarget,
} from "$lib/components/circleChat/types";
import type { HostedBlockSource } from "$lib/components/editor/adapters/integrationBlockRows";
import type {
  DirectAgentReactionSource,
  MemberReactionActorSource,
} from "$lib/components/reactions/reactionActors";
import { m } from "@reintersect/copy/messages";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import {
  plainTextFromContent,
  QUOTE_NODE_TYPE,
  UPLOAD_NODE_TYPES,
  VOICE_MEMO,
} from "@reintersect/tiptap/isomorphic";
import {
  DmAppSystemDataSchema,
  DmCallSystemDataSchema,
  DmMoveLinkSystemDataSchema,
  DmSystemDataSchema,
} from "@reintersect/zero/mutations";
import { Array, Match, Option, Order, Predicate, pipe, Schema } from "effect";
import { invokedByOf } from "$lib/components/circleChat/apps/invocations/invokedBy";
import {
  isGifContent,
  messageContent,
  trayItems,
  uploadOrder,
  withoutUploads,
} from "$lib/components/circleChat/rowContent";
import { chatAuthor, memberAuthor } from "$lib/components/circleChat/rowLabels";
import { callHeadline } from "$lib/components/circleChat/rows";
import { hostedIntegrationBlocksOf } from "$lib/components/editor/adapters/integrationBlockRows";
import { groupDirectReactions } from "$lib/components/reactions/reactionActors";

interface DmAppSource {
  readonly id: string;
  readonly name: string;
  readonly iconAssetId?: string | null;
}

interface DmInvocationAppSource {
  readonly app?: DmAppSource | null | undefined;
}

type DmInvocationSource = InvokedBySource & DmInvocationAppSource;

export interface DmReplySource {
  readonly id: string;
  readonly kind?: MemberChatMessageKind;
  readonly content: unknown;
  readonly fromMemberId: string;
  readonly fromMember?: MemberSource | null | undefined;
  readonly systemData?: unknown;
  readonly appInvocationResult?: DmInvocationAppSource | null | undefined;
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
  readonly voiceMemos?: ReadonlyArray<VoiceMemoSource> | undefined;
  readonly reactions: ReadonlyArray<MemberReactionActorSource>;
  readonly agentReactions?: ReadonlyArray<DirectAgentReactionSource> | undefined;
  readonly appInvocationResult?: DmInvocationSource | null | undefined;
  readonly integrationBlocks?: ReadonlyArray<HostedBlockSource> | undefined;
}

export interface DmRowContext {
  readonly viewerId: string;
}

const decodeCallData = Schema.decodeUnknownOption(DmCallSystemDataSchema);

const decodeMoveRequestData = Schema.decodeUnknownOption(DmSystemDataSchema);

const decodeMoveLinkData = Schema.decodeUnknownOption(DmMoveLinkSystemDataSchema);

const decodeAppData = Schema.decodeUnknownOption(DmAppSystemDataSchema);

const UPLOAD_TYPES: ReadonlySet<string> = new Set(UPLOAD_NODE_TYPES);

const isLinkedUpload = (node: JSONContent, linked: ReadonlySet<string>) =>
  node.type === VOICE_MEMO ||
  (UPLOAD_TYPES.has(node.type ?? "") &&
    pipe(
      Option.fromNullable(node.attrs?.id),
      Option.filter(Predicate.isString),
      Option.exists((id) => linked.has(id)),
    ));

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

interface DmAuthorOptions extends Omit<DmReplySource, "id" | "content"> {
  readonly viewerId: string;
}

const senderAuthor = ({ kind, fromMemberId, fromMember, viewerId }: DmAuthorOptions) =>
  kind === "agent"
    ? chatAuthor({
        actor: { id: CIRCLE_AGENT_ACTOR_ID, kind: "agent" },
        fallbackId: CIRCLE_AGENT_ACTOR_ID,
        viewerId,
      })
    : memberAuthor(fromMember, { memberId: fromMemberId, viewerId });

const dmAuthor = (options: DmAuthorOptions): ChatAuthor =>
  Option.match(decodeAppData(options.systemData), {
    onNone: () => senderAuthor(options),
    onSome: ({ appId, installId }) =>
      chatAuthor({
        actor: {
          id: installId,
          kind: "app",
          appInstall: {
            app: options.appInvocationResult?.app ?? {
              id: appId,
              name: m.chat_app_actions_unknown_app(),
            },
          },
        },
        fallbackId: installId,
        viewerId: options.viewerId,
      }),
  });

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
          snippet: plainTextFromContent(withoutUploads(messageContent(reply.content)), {
            ignoreBlocks: [QUOTE_NODE_TYPE],
          }),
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
    attachments: trayItems({
      attachments: message.attachments,
      content,
      voiceMemos: message.voiceMemos,
    }),
    reactions: groupDirectReactions(message),
    filing: { kind: "direct" },
    conversation: null,
    proactive: null,
    hint: null,
    run: null,
    invocation: invokedByOf(message.appInvocationResult, viewerId),
    integrationBlocks: hostedIntegrationBlocksOf(message),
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

const isMessageRow = ({ kind, systemData }: DmMessageSource) =>
  MESSAGE_KINDS.has(kind) || Option.isSome(decodeAppData(systemData));

export const dmChatRow = (message: DmMessageSource, context: DmRowContext): ChatRow =>
  isMessageRow(message) ? dmMessageRow(message, context) : dmSystemRow(message, context);

const chronological = Order.combine(
  Order.mapInput(Order.number, ({ createdAt }: DmMessageSource) => createdAt),
  Order.mapInput(Order.string, ({ id }: DmMessageSource) => id),
);

export const dmChatRows = (messages: ReadonlyArray<DmMessageSource>, context: DmRowContext) =>
  Array.map(Array.sort(messages, chronological), (message) => dmChatRow(message, context));
