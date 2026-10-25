import type { VoiceTopicLinkView } from "$lib/components/circleChat/tray/types";
import type {
  AnchorSource,
  CallParticipantSource,
  CallSource,
  MessageSource,
  PaneEventSource,
  RowContext,
  StreamCardSource,
  StreamSource,
} from "./rowSources";
import type {
  CallCard,
  ChatAnchorRow,
  ChatCallRow,
  ChatMessageRow,
  ChatRow,
  ConversationLabel,
  InlineReplyTarget,
  RelatedConversation,
} from "./types";
import { conversationTitleText } from "@reintersect/effect/clientUtils";
import { plainTextFromContent, QUOTE_NODE_TYPE } from "@reintersect/tiptap/isomorphic";
import { JsonContentSchema } from "@reintersect/tiptap/isomorphic/validators";
import { needsLabel } from "@reintersect/voice";
import { postCounts } from "@reintersect/zero/helpers";
import { Array, Match, Option, Predicate, pipe, Schema } from "effect";
import { recapSettled } from "$lib/components/calls/recap/recapVoices";
import { invokedByOf } from "$lib/components/circleChat/apps/invocations/invokedBy";
import { hostedIntegrationBlocksOf } from "$lib/components/editor/adapters/integrationBlockRows";
import { externalWaitViews, withExternalWaitAuthors } from "$lib/components/persons/personCardView";
import { groupReactionActors, teamReactionActor } from "$lib/components/reactions/reactionActors";
import { isGifContent, messageContent, trayItems, uploadOrder, withoutUploads } from "./rowContent";
import {
  chatAuthor,
  conversationLabel,
  filingState,
  memberAuthor,
  membersWhere,
} from "./rowLabels";
import { messageRun, proactiveMessage, replyHint } from "./rowMachine";

const decodeSummaryHeadline = Schema.decodeUnknownOption(
  Schema.Struct({ headline: Schema.String }),
);

const replyTarget = (message: MessageSource, viewerId: string) =>
  pipe(
    Option.fromNullable(message.replyToMessageId),
    Option.map((messageId) =>
      Option.match(Option.fromNullable(message.replyToMessage), {
        onNone: (): InlineReplyTarget => ({ kind: "unavailable", messageId }),
        onSome: (reply): InlineReplyTarget => {
          const content = messageContent(reply.content);

          return {
            kind: "message",
            messageId,
            streamEntryId: reply.streamEntry?.id ?? null,
            author: chatAuthor({ actor: reply.author, fallbackId: reply.authorId, viewerId }),
            snippet: plainTextFromContent(withoutUploads(content), {
              ignoreBlocks: [QUOTE_NODE_TYPE],
            }),
            attachmentCount: uploadOrder(content).length,
          };
        },
      }),
    ),
    Option.getOrNull,
  );

export const streamLabel = (card: StreamCardSource, context: RowContext) =>
  conversationLabel({
    ...context,
    card,
    waitingOn: withExternalWaitAuthors(
      membersWhere({
        members: card.members ?? [],
        keep: (member) => member.waitingOn,
        viewerId: context.viewerId,
      }),
      externalWaitViews(card.externalWaits ?? []),
    ),
    latest: card.statusChanges?.[0],
  });

export interface MessageCards {
  readonly conversation: ConversationLabel | null;
  readonly related: RelatedConversation | null;
  readonly topics?: ReadonlyArray<VoiceTopicLinkView> | undefined;
}

export const withMessageCards = (
  row: ChatMessageRow,
  { conversation, related, topics }: MessageCards,
): ChatMessageRow => ({
  ...row,
  conversation,
  proactive: row.proactive === null ? null : { ...row.proactive, related },
  memoTopics: topics,
});

interface MessageRowOptions extends RowContext {
  readonly entryId: string;
}

export const messageRow = (
  message: MessageSource,
  { entryId, ...context }: MessageRowOptions,
): ChatMessageRow => {
  const content = messageContent(message.content);
  const body = withoutUploads(content);

  return {
    kind: "message",
    entryId,
    messageId: message.id,
    createdAt: message.createdAt,
    saidAt: message.saidAt ?? null,
    updatedAt: message.updatedAt ?? message.editedAt ?? message.createdAt,
    editedAt: message.editedAt,
    author: chatAuthor({
      actor: message.author,
      fallbackId: message.authorId,
      viewerId: context.viewerId,
    }),
    content: body,
    sourceContent: content,
    plainText: plainTextFromContent(body),
    isGif: isGifContent(content),
    replyTo: replyTarget(message, context.viewerId),
    attachments: trayItems({
      attachments: message.attachments,
      content,
      voiceMemos: message.voiceMemos,
    }),
    reactions: groupReactionActors(message.reactions, teamReactionActor),
    filing: filingState(message),
    conversation: null,
    proactive: pipe(
      Option.fromNullable(message.proactive),
      Option.map((proactive) => proactiveMessage(proactive, context)),
      Option.getOrNull,
    ),
    hint: replyHint(message.hint, context.viewerId),
    run: messageRun(message, context),
    invocation: invokedByOf(message.appInvocationResult, context.viewerId),
    integrationBlocks: hostedIntegrationBlocksOf(message),
  };
};

const anchorRow = (row: StreamSource, context: RowContext) =>
  Option.flatMap(Option.fromNullable(row.post), (post) =>
    Option.map(Option.fromNullable(post.card), (card) => anchorFrom({ row, post, card, context })),
  );

interface AnchorOptions {
  readonly row: StreamSource;
  readonly post: AnchorSource;
  readonly card: StreamCardSource;
  readonly context: RowContext;
}

const ANCHOR_REPLIERS_MAX = 3;

const anchorRepliers = ({ post, card, context }: Omit<AnchorOptions, "row">) => {
  const authorMemberId = post.author?.member?.id ?? post.authorId;

  return membersWhere({
    members: card.members ?? [],
    keep: (member) => member.participant && member.memberId !== authorMemberId,
    viewerId: context.viewerId,
  }).slice(0, ANCHOR_REPLIERS_MAX);
};

const anchorFrom = ({ row, post, card, context }: AnchorOptions): ChatAnchorRow => {
  const opening = withoutUploads(messageContent(post.content));

  return {
    kind: "anchor",
    entryId: row.id,
    createdAt: row.createdAt,
    author: chatAuthor({
      actor: post.author,
      fallbackId: post.authorId,
      viewerId: context.viewerId,
    }),
    conversation: streamLabel(card, context),
    opening,
    openingText: plainTextFromContent(opening),
    replyCount: postCounts(post).commentCount,
    repliers: anchorRepliers({ post, card, context }),
    lastReplyAt: card.lastMessageAt,
    reactions: groupReactionActors(post.reactions, teamReactionActor),
  };
};

export const callHeadline = ({
  liveHeadline,
  summary,
}: Pick<CallSource, "liveHeadline" | "summary">) =>
  liveHeadline ??
  pipe(
    decodeSummaryHeadline(summary),
    Option.map(({ headline }) => headline),
    Option.getOrNull,
  );

const humanKey = ({ id, memberId, personId }: CallParticipantSource) => memberId ?? personId ?? id;

const humanCount = ({ participants }: Pick<CallSource, "participants">) => {
  const heardDevices = new Set(
    Array.filterMap(participants, ({ kind, deviceParticipantId }) =>
      kind === "voice" ? Option.fromNullable(deviceParticipantId) : Option.none(),
    ),
  );

  return Array.dedupe(
    Array.filterMap(participants, (participant) =>
      participant.kind === "agent" || heardDevices.has(participant.id)
        ? Option.none()
        : Option.some(humanKey(participant)),
    ),
  ).length;
};

const unnamedVoicesFor = (
  { participants, processingStatus }: Pick<CallSource, "participants" | "processingStatus">,
  viewerId: string,
) =>
  recapSettled(processingStatus) &&
  Array.some(
    participants,
    ({ memberId, firstJoinedAt }) =>
      memberId === viewerId && Predicate.isNotNullable(firstJoinedAt),
  )
    ? Array.filter(
        participants,
        ({ kind, voiceResolution }) => kind === "voice" && needsLabel(voiceResolution ?? null),
      ).length
    : 0;

const decodeTitle = Schema.decodeUnknownOption(JsonContentSchema);

const meetingName = ({ post, title }: Pick<CallSource, "post" | "title">) =>
  pipe(
    conversationTitleText({
      written: Option.getOrUndefined(Option.map(decodeTitle(post?.title), plainTextFromContent)),
      machine: post?.aiGeneratedTitle,
    }),
    Option.orElse(() => conversationTitleText({ written: title, machine: undefined })),
    Option.getOrNull,
  );

export const callCard = (
  call: CallSource & { readonly postId: string },
  viewerId: string,
): CallCard => ({
  callId: call.id,
  postId: call.postId,
  title: meetingName(call),
  status: call.status,
  scheduledFor: call.scheduledFor,
  startedAt: call.startedAt,
  durationSeconds: call.durationSeconds,
  nobodyJoined: call.endReason === "neverJoined",
  startedBy: memberAuthor(call.createdBy, { memberId: call.createdById, viewerId }),
  participantCount: humanCount(call),
  inRoom: call.origin === "room",
  unnamedVoices: unnamedVoicesFor(call, viewerId),
  headline: callHeadline(call),
  topics: [],
});

export const streamRow = (row: StreamSource, context: RowContext): ChatRow | null =>
  Match.value(row.kind).pipe(
    Match.when("message", () =>
      pipe(
        Option.fromNullable(row.message),
        Option.map((message): ChatRow => messageRow(message, { ...context, entryId: row.id })),
        Option.getOrNull,
      ),
    ),
    Match.when("conversation", () => Option.getOrNull(anchorRow(row, context))),
    Match.when("call", () =>
      pipe(
        Option.fromNullable(row.call),
        Option.flatMap((call) =>
          Option.map(Option.fromNullable(call.postId), (postId) => ({ ...call, postId })),
        ),
        Option.map(
          (call): ChatCallRow => ({
            kind: "call",
            entryId: row.id,
            createdAt: row.createdAt,
            call: callCard(call, context.viewerId),
            conversation: null,
          }),
        ),
        Option.getOrNull,
      ),
    ),
    Match.exhaustive,
  );

export const streamRows = (rows: ReadonlyArray<StreamSource>, context: RowContext) =>
  Array.filterMap(rows, (row) => Option.fromNullable(streamRow(row, context)));

export const paneMessageRow = (event: PaneEventSource, context: RowContext) =>
  pipe(
    Option.fromNullable(event.reply),
    Option.map((reply) =>
      messageRow(reply, { ...context, entryId: reply.streamEntry?.id ?? event.id }),
    ),
    Option.getOrNull,
  );
