import type {
  AnchorSource,
  CallSource,
  MessageSource,
  PaneEventSource,
  ProactiveRelatedSource,
  RowContext,
  StreamCardLookups,
  StreamCardSource,
  StreamContext,
  StreamSource,
} from "./rowSources";
import type {
  CallCard,
  ChatAnchorRow,
  ChatCallRow,
  ChatMessageRow,
  ChatRow,
  InlineReplyTarget,
} from "./types";
import { plainTextFromContent } from "@reintersect/tiptap/isomorphic";
import { postCounts } from "@reintersect/zero/helpers";
import { Array, Match, Option, pipe, Schema } from "effect";
import { groupReactionActors, teamReactionActor } from "@/components/reactions/reactionActors";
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
            snippet: plainTextFromContent(withoutUploads(content)),
            attachmentCount: uploadOrder(content).length,
          };
        },
      }),
    ),
    Option.getOrNull,
  );

const streamLabel = (card: StreamCardSource, context: RowContext) =>
  conversationLabel({
    ...context,
    card,
    waitingOn: membersWhere({
      members: card.members ?? [],
      keep: (member) => member.waitingOn,
      viewerId: context.viewerId,
    }),
    latest: card.statusChanges?.[0],
  });

const cardLabel = (card: StreamCardSource | undefined, context: RowContext) =>
  pipe(
    Option.fromNullable(card),
    Option.map((found) => streamLabel(found, context)),
    Option.getOrNull,
  );

interface MessageRowOptions extends RowContext {
  readonly entryId: string;
  readonly card?: StreamCardSource | undefined;
  readonly related?: ProactiveRelatedSource | undefined;
}

export const messageRow = (
  message: MessageSource,
  { entryId, card, related, ...context }: MessageRowOptions,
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
    attachments: trayItems({ attachments: message.attachments, content }),
    reactions: groupReactionActors(message.reactions, teamReactionActor),
    filing: filingState(message),
    conversation: cardLabel(card, context),
    proactive: pipe(
      Option.fromNullable(message.proactive),
      Option.map((proactive) => proactiveMessage(proactive, { ...context, related })),
      Option.getOrNull,
    ),
    hint: replyHint(message.hint),
    run: messageRun(message, context),
    integrationBlocks: message.integrationBlocks,
    integrationBlockMirrors: message.integrationBlockMirrors,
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

export const callCard = (
  call: CallSource & { readonly postId: string },
  viewerId: string,
): CallCard => ({
  callId: call.id,
  postId: call.postId,
  title: call.title,
  status: call.status,
  scheduledFor: call.scheduledFor,
  startedAt: call.startedAt,
  durationSeconds: call.durationSeconds,
  nobodyJoined: call.endReason === "neverJoined",
  startedBy: memberAuthor(call.createdBy, { memberId: call.createdById, viewerId }),
  participantCount: call.participants.length,
  headline: callHeadline(call),
  topics: [],
});

const lookup = <T>(read: ((id: string) => T | undefined) | undefined, id: string | null) =>
  pipe(
    Option.fromNullable(id),
    Option.flatMap((key) => Option.fromNullable(read?.(key))),
    Option.getOrUndefined,
  );

export const streamRowCards = (
  row: StreamSource,
  { cardOf, relatedCardOf }: StreamCardLookups,
) => ({
  card: lookup(cardOf, row.message?.postId ?? null),
  related: lookup(relatedCardOf, row.message?.proactive?.relatedPostId ?? null),
});

export const streamRow = (
  row: StreamSource,
  { cardOf, relatedCardOf, ...context }: StreamContext,
): ChatRow | null =>
  Match.value(row.kind).pipe(
    Match.when("message", () =>
      pipe(
        Option.fromNullable(row.message),
        Option.map(
          (message): ChatRow =>
            messageRow(message, {
              ...context,
              ...streamRowCards(row, { cardOf, relatedCardOf }),
              entryId: row.id,
            }),
        ),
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

export const streamRows = (rows: ReadonlyArray<StreamSource>, context: StreamContext) =>
  Array.filterMap(rows, (row) => Option.fromNullable(streamRow(row, context)));

export const paneMessageRow = (event: PaneEventSource, context: RowContext) =>
  pipe(
    Option.fromNullable(event.reply),
    Option.map((reply) =>
      messageRow(reply, { ...context, entryId: reply.streamEntry?.id ?? event.id }),
    ),
    Option.getOrNull,
  );
