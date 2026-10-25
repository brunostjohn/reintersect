import type { Prisma } from "@reintersect/database";
import type { ContextTranscriptMessage } from "#referenceContext/transcript";
import { ACTOR_IDENTITY_SELECT, PrismaService } from "@reintersect/database";
import { replyQuestionParts } from "@reintersect/effect/utils";
import { proseText } from "@reintersect/tiptap/isomorphic/contentHelpers";
import { convertToMarkdown } from "@reintersect/tiptap/server";
import { Array, Effect, Option } from "effect";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";
import { buildChatWindowTranscript, firstName } from "#referenceContext/transcript";
import { CONNECT_MIRRORED_CHAT_MESSAGE_WHERE } from "#services/connectedCircles";

const REFERENCE_CONTEXT_CHAT_WINDOW = 20;

const REFERENCE_CONTEXT_CHAT_PROSE_MESSAGES = 6;

const PUBLISHED_IN_STREAM = { ...PUBLISHED_COMMENT, streamEntry: { isNot: null } } as const;

const NEWEST_FIRST = [{ createdAt: "desc" as const }, { id: "desc" as const }];

const CHAT_WINDOW_SELECT = {
  id: true,
  content: true,
  author: { select: ACTOR_IDENTITY_SELECT },
  connectReplica: { select: { object: { select: { originPeer: { select: { kind: true } } } } } },
  chatArchiveMessage: { select: { provider: true } },
} satisfies Prisma.TeamMessageBoardPostCommentSelect;

type ChatWindowRow = Prisma.TeamMessageBoardPostCommentGetPayload<{
  select: typeof CHAT_WINDOW_SELECT;
}>;

const fromDiscord = ({ chatArchiveMessage, connectReplica }: ChatWindowRow) =>
  connectReplica?.object.originPeer.kind === "discord" ||
  chatArchiveMessage?.provider === "discord";

export interface RenderChatWindowOptions {
  readonly commentId: string;
  readonly sharedOnly: boolean;
}

export const renderChatWindow = Effect.fn("referenceContext.chatWindow.render")(function* ({
  commentId,
  sharedOnly,
}: RenderChatWindowOptions) {
  const db = yield* PrismaService;

  const host = yield* db.teamMessageBoardPostComment
    .findUnique({
      where: { id: commentId },
      select: { ...CHAT_WINDOW_SELECT, teamId: true, createdAt: true },
    })
    .pipe(
      Effect.map((row) =>
        Option.filter(Option.fromNullable(row), (message) => message.teamId !== null),
      ),
    );

  if (Option.isNone(host)) return Option.none();

  const { createdAt, teamId } = host.value;
  const earlier = yield* db.teamMessageBoardPostComment.findMany({
    where: {
      teamId,
      id: { not: commentId },
      createdAt: { lte: createdAt },
      ...(sharedOnly ? CONNECT_MIRRORED_CHAT_MESSAGE_WHERE : PUBLISHED_IN_STREAM),
    },
    orderBy: NEWEST_FIRST,
    take: REFERENCE_CONTEXT_CHAT_WINDOW - 1,
    select: CHAT_WINDOW_SELECT,
  });
  const window = [...Array.reverse(earlier), host.value];
  const messages = yield* Effect.forEach(window, (row) =>
    convertToMarkdown("comments", row.content).pipe(
      Effect.map(
        (body): ContextTranscriptMessage => ({
          author: firstName(row.author),
          body,
          sharesLink: row.id === commentId,
        }),
      ),
    ),
  );

  return Option.some({
    discordContent: Array.some(window, fromDiscord),
    hostContent: host.value.content,
    messageIds: Array.map(window, ({ id }) => id),
    prose: replyQuestionParts(
      proseText(
        ...Array.map(
          Array.takeRight(window, REFERENCE_CONTEXT_CHAT_PROSE_MESSAGES),
          ({ content }) => content,
        ),
      ),
    ).body,
    transcript: buildChatWindowTranscript(messages),
  });
});
