import type { Prisma } from "@reintersect/database";
import type { ActorIdentitySource } from "@reintersect/effect/utils";
import { ACTOR_IDENTITY_SELECT, PrismaService } from "@reintersect/database";
import {
  actorIdentity,
  hasActorIdentitySource,
  replyQuestionParts,
} from "@reintersect/effect/utils";
import { proseText } from "@reintersect/tiptap/isomorphic/contentHelpers";
import { convertToMarkdown } from "@reintersect/tiptap/server";
import { Array, Effect, HashMap, Option, pipe } from "effect";
import {
  AGENT_MESSAGE_BUDGETS,
  AGENT_MESSAGE_REPLY_SELECT,
  loadAgentMessages,
  postMessageInput,
  replyMessageInput,
} from "#ai/agentMessages/index";
import { Audience } from "#ai/tools/audience";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";
import { CONNECT_SHARED_REPLY_WHERE } from "#services/connectedCircles";

export const REFERENCE_CONTEXT_TRANSCRIPT_MAX_CHARS = 16_000;

const BLOCK_SEPARATOR = "\n\n";
const HOST_MARKER = " (this message shares the link)";
const TITLE_LABEL = "Title: ";
const UNNAMED_AUTHOR = "Someone";
const POST_HOST_KEY = "post";

export interface ContextTranscriptMessage {
  readonly author: string;
  readonly body: string;
  readonly sharesLink: boolean;
}

export interface BuildContextTranscriptOptions {
  readonly opening: ContextTranscriptMessage;
  readonly replies: ReadonlyArray<ContextTranscriptMessage>;
  readonly title: string;
}

const renderMessage = ({ author, body, sharesLink }: ContextTranscriptMessage) =>
  `${author}${sharesLink ? HOST_MARKER : ""}: ${body}`;

const joinedLength = (blocks: ReadonlyArray<string>) =>
  Array.reduce(blocks, 0, (total, block) => total + block.length) +
  Math.max(0, blocks.length - 1) * BLOCK_SEPARATOR.length;

const hostBlocksOf = (messages: ReadonlyArray<ContextTranscriptMessage>) =>
  pipe(
    Array.findLast(messages, (message) => message.sharesLink),
    Option.map(renderMessage),
    Option.toArray,
  );

const newestWithin = (messages: ReadonlyArray<ContextTranscriptMessage>, reserved: number) =>
  pipe(
    Array.filter(messages, (message) => !message.sharesLink),
    Array.reverse,
    Array.reduce(
      { blocks: Array.empty<string>(), full: false, used: reserved },
      (state, message) => {
        if (state.full) return state;

        const block = renderMessage(message);
        const used = state.used + block.length + BLOCK_SEPARATOR.length;

        return used > REFERENCE_CONTEXT_TRANSCRIPT_MAX_CHARS
          ? { blocks: state.blocks, full: true, used: state.used }
          : { blocks: Array.prepend(state.blocks, block), full: false, used };
      },
    ),
    ({ blocks }) => blocks,
  );

export const buildContextTranscript = ({
  opening,
  replies,
  title,
}: BuildContextTranscriptOptions) => {
  const header = `${TITLE_LABEL}${title}`;
  const hostBlocks = hostBlocksOf(replies);
  const kept = newestWithin(replies, joinedLength([header, renderMessage(opening), ...hostBlocks]));
  const transcript = Array.join(
    [header, renderMessage(opening), ...kept, ...hostBlocks],
    BLOCK_SEPARATOR,
  );

  if (transcript.length <= REFERENCE_CONTEXT_TRANSCRIPT_MAX_CHARS) return transcript;

  const overflow = transcript.length - REFERENCE_CONTEXT_TRANSCRIPT_MAX_CHARS;
  const trimmedOpening = renderMessage({
    ...opening,
    body: opening.body.slice(0, Math.max(0, opening.body.length - overflow)),
  });

  return Array.join([header, trimmedOpening, ...kept, ...hostBlocks], BLOCK_SEPARATOR);
};

export const buildChatWindowTranscript = (messages: ReadonlyArray<ContextTranscriptMessage>) => {
  const hostBlocks = hostBlocksOf(messages);
  const kept = newestWithin(messages, joinedLength(hostBlocks));

  return Array.join([...kept, ...hostBlocks], BLOCK_SEPARATOR).slice(
    0,
    REFERENCE_CONTEXT_TRANSCRIPT_MAX_CHARS,
  );
};

const CONTEXT_POST_SELECT = {
  id: true,
  teamId: true,
  title: true,
  content: true,
  createdAt: true,
  author: { select: ACTOR_IDENTITY_SELECT },
  team: { select: { orgId: true } },
} satisfies Prisma.TeamMessageBoardPostSelect;

const CONTEXT_REPLY_EVENT_SELECT = {
  reply: { select: AGENT_MESSAGE_REPLY_SELECT },
} satisfies Prisma.TeamMessageBoardPostEventSelect;

type ContextReply = NonNullable<
  Prisma.TeamMessageBoardPostEventGetPayload<{
    select: typeof CONTEXT_REPLY_EVENT_SELECT;
  }>["reply"]
>;

export const firstName = (author: ActorIdentitySource) =>
  pipe(
    Option.liftPredicate(author, hasActorIdentitySource),
    Option.map((source) => actorIdentity(source).firstName.split(" ")[0] ?? ""),
    Option.filter((name) => name.length > 0),
    Option.getOrElse(() => UNNAMED_AUTHOR),
  );

const sharedThreadReplyWhere = (hostKey: string) =>
  ({
    ...PUBLISHED_COMMENT,
    OR: [{ id: hostKey }, CONNECT_SHARED_REPLY_WHERE],
  }) satisfies Prisma.TeamMessageBoardPostCommentWhereInput;

interface ThreadRepliesOptions {
  readonly hostKey: string;
  readonly postId: string;
  readonly sharedOnly: boolean;
}

const threadReplies = Effect.fn("referenceContext.transcript.replies")(function* ({
  hostKey,
  postId,
  sharedOnly,
}: ThreadRepliesOptions) {
  const db = yield* PrismaService;

  if (hostKey === POST_HOST_KEY) return Option.some(Array.empty<ContextReply>());

  const host = yield* db.teamMessageBoardPostEvent
    .findFirst({
      where: { rootPostId: postId, kind: "reply", replyId: hostKey },
      select: { sortPath: true },
    })
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isNone(host)) return Option.none();

  const events = yield* db.teamMessageBoardPostEvent.findMany({
    where: {
      rootPostId: postId,
      kind: "reply",
      sortPath: { lte: host.value.sortPath },
      reply: { is: sharedOnly ? sharedThreadReplyWhere(hostKey) : PUBLISHED_COMMENT },
    },
    orderBy: [{ sortPath: "asc" }, { id: "asc" }],
    select: CONTEXT_REPLY_EVENT_SELECT,
  });

  return Option.some(Array.filterMap(events, ({ reply }) => Option.fromNullable(reply)));
});

export interface RenderContextTranscriptOptions {
  readonly hostKey: string;
  readonly postId: string;
  readonly sharedOnly: boolean;
}

export const renderContextTranscript = Effect.fn("referenceContext.transcript.render")(function* ({
  hostKey,
  postId,
  sharedOnly,
}: RenderContextTranscriptOptions) {
  const db = yield* PrismaService;

  const post = yield* db.teamMessageBoardPost
    .findUnique({ where: { id: postId }, select: CONTEXT_POST_SELECT })
    .pipe(Effect.map(Option.fromNullable));
  const replies = yield* threadReplies({ hostKey, postId, sharedOnly });

  if (Option.isNone(post) || Option.isNone(replies)) return Option.none();

  const title = yield* convertToMarkdown("title", post.value.title);
  const rendered = yield* loadAgentMessages({
    rows: [postMessageInput(post.value), ...Array.map(replies.value, replyMessageInput)],
    audience: Audience.Caller(),
    viewer: Option.none(),
    budget: AGENT_MESSAGE_BUDGETS.opening,
    replyScope: { circleId: post.value.teamId, sharedOnly },
    organizationId: post.value.team.orgId,
  });
  const bodies = HashMap.fromIterable(Array.map(rendered, ({ id, body }) => [id, body] as const));
  const bodyOf = (id: string) => Option.getOrElse(HashMap.get(bodies, id), () => "");
  const replyMessages = Array.map(
    replies.value,
    (reply): ContextTranscriptMessage => ({
      author: firstName(reply.author),
      body: bodyOf(reply.id),
      sharesLink: reply.id === hostKey,
    }),
  );
  const transcript = buildContextTranscript({
    opening: {
      author: firstName(post.value.author),
      body: bodyOf(post.value.id),
      sharesLink: hostKey === POST_HOST_KEY,
    },
    replies: replyMessages,
    title,
  });
  const hostContent = pipe(
    Array.findFirst(replies.value, (reply) => reply.id === hostKey),
    Option.map(({ content }) => content),
    Option.getOrNull,
  );

  return Option.some({
    hostContent: hostContent ?? post.value.content,
    messageIds: Array.map(replies.value, ({ id }) => id),
    prose: replyQuestionParts(proseText(hostContent, post.value.content)).body,
    transcript,
  });
});
