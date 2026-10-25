import type { Prisma, PrismaService } from "@reintersect/database";
import type { JSONContent } from "@tiptap/core";
import type { HydrateSearchResultsOptions } from "#services/reintersectSearch/results";
import type {
  ReintersectSearchCircle,
  ReintersectSearchResult,
} from "#services/reintersectSearch/types";
import { ACTOR_IDENTITY_SELECT } from "@reintersect/database";
import { getChatMessagePermalink, getReplyPermalink } from "@reintersect/effect/schema";
import { actorIdentity, appUrl } from "@reintersect/effect/utils";
import { conversationTitlePlainText } from "@reintersect/tiptap/server";
import { Array, Effect, HashMap, Option, pipe, Tuple } from "effect";
import { sharedRepliesOnly } from "#ai/tools/audience";
import { cardTitle } from "#ai/tools/conversationCard";
import { isChatMessage } from "#ai/tools/conversationReplies";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";
import { CONNECT_SHARED_REPLY_WHERE } from "#services/connectedCircles";
import { activeCircleWhere } from "#services/reintersectSearch/access";
import { byId, circleContext, excerpt } from "#services/reintersectSearch/format";

const MESSAGE_SELECT = {
  id: true,
  createdAt: true,
  saidAt: true,
  teamId: true,
  postId: true,
  repliesToId: true,
  author: { select: ACTOR_IDENTITY_SELECT },
  streamEntry: { select: { id: true } },
  post: {
    select: {
      id: true,
      teamId: true,
      title: true,
      aiGeneratedTitle: true,
      card: { select: { titleText: true } },
    },
  },
} satisfies Prisma.TeamMessageBoardPostCommentSelect;

type MessageRow = Prisma.TeamMessageBoardPostCommentGetPayload<{ select: typeof MESSAGE_SELECT }>;

interface FiledIn {
  readonly id: string;
  readonly title: string;
}

interface MessageResultOptions {
  readonly circle: ReintersectSearchCircle;
  readonly conversation: Option.Option<FiledIn>;
  readonly excerpt: string;
  readonly row: MessageRow;
}

const conversationTitle = (post: NonNullable<MessageRow["post"]>) =>
  Option.match(Option.flatMap(Option.fromNullable(post.card), cardTitle), {
    onSome: Effect.succeed,
    onNone: () =>
      conversationTitlePlainText({
        title: post.title as JSONContent,
        aiGeneratedTitle: post.aiGeneratedTitle,
      }),
  }).pipe(Effect.map((title) => ({ id: post.id, title })));

const messageResult = ({
  circle,
  conversation,
  excerpt: text,
  row,
}: MessageResultOptions): ReintersectSearchResult =>
  Option.match(
    Option.filter(conversation, () => !isChatMessage(row)),
    {
      onNone: () => ({
        kind: "chatMessage" as const,
        authorName: actorIdentity(row.author).name,
        circle: circleContext(circle),
        ...Option.match(conversation, {
          onNone: () => ({}),
          onSome: ({ id, title }) => ({ conversationId: id, conversationTitle: title }),
        }),
        createdAt: row.saidAt ?? row.createdAt,
        excerpt: text,
        link: getChatMessagePermalink({ origin: appUrl, teamSlug: circle.slug, messageId: row.id }),
        messageId: row.id,
      }),
      onSome: (filed) => ({
        kind: "reply" as const,
        authorName: actorIdentity(row.author).name,
        circle: circleContext(circle),
        conversationId: filed.id,
        conversationTitle: filed.title,
        createdAt: row.createdAt,
        excerpt: text,
        id: row.id,
        url: getReplyPermalink({
          origin: appUrl,
          parentReplyId: row.repliesToId,
          postId: filed.id,
          replyId: row.id,
          teamSlug: circle.slug,
        }),
      }),
    },
  );

export const makeMessageResultHydrator = (db: PrismaService) =>
  Effect.fn("ai.reintersectSearch.hydrateMessages")(function* ({
    circles,
    hits,
    subject,
  }: HydrateSearchResultsOptions) {
    const sharedOnly = yield* sharedRepliesOnly;

    const hitsById = byId(Array.filter(hits, (hit) => hit._federation.indexUid === "comments"));
    const ids = Array.fromIterable(HashMap.keys(hitsById));

    if (!Array.isNonEmptyReadonlyArray(ids))
      return HashMap.empty<string, ReintersectSearchResult>();

    const circleWhere = activeCircleWhere(subject);
    const rows = yield* db.teamMessageBoardPostComment.findMany({
      where: {
        ...PUBLISHED_COMMENT,
        id: { in: ids },
        AND: [{ OR: [{ post: { team: circleWhere } }, { postId: null, team: circleWhere }] }],
        ...(sharedOnly ? CONNECT_SHARED_REPLY_WHERE : {}),
      },
      select: MESSAGE_SELECT,
    });
    const filed = yield* Effect.forEach(rows, (row) =>
      Effect.map(
        Effect.transposeMapOption(Option.fromNullable(row.post), conversationTitle),
        (conversation) => ({ conversation, row }),
      ),
    );
    const circlesById = byId(circles);

    return HashMap.fromIterable(
      Array.filterMap(filed, ({ conversation, row }) =>
        pipe(
          Option.fromNullable(row.teamId ?? row.post?.teamId),
          Option.flatMap((teamId) => HashMap.get(circlesById, teamId)),
          Option.map((circle) => {
            const hit = Option.getOrUndefined(HashMap.get(hitsById, row.id));

            return Tuple.make(
              row.id,
              messageResult({
                circle,
                conversation,
                excerpt: excerpt(
                  hit?._formatted?.contentWithoutMarkdown,
                  hit?.contentWithoutMarkdown,
                ),
                row,
              }),
            );
          }),
        ),
      ),
    );
  });
