import type { Prisma } from "@reintersect/database";
import type { JSONContent } from "@tiptap/core";
import { PrismaService } from "@reintersect/database";
import { S3Service } from "@reintersect/effect/services";
import { convertToMarkdown, convertToText } from "@reintersect/tiptap/utils";
import { Effect, Option } from "effect";
import removeMarkdown from "remove-markdown";

const POST_SEARCH_INCLUDE = {
  author: { include: { user: true } },
  team: true,
} as const;

type SearchPost = Prisma.TeamMessageBoardPostGetPayload<{
  include: typeof POST_SEARCH_INCLUDE;
}>;

const buildPostDocument = Effect.fn("meilisearch.buildPostDocument")(function* (post: SearchPost) {
  const { getFileIfKey } = yield* S3Service;
  const firstName = yield* Option.fromNullable(post.author.user.firstName);
  const lastName = yield* Option.fromNullable(post.author.user.lastName);
  const title = post.title as JSONContent;
  const content = post.content as JSONContent;
  const summary = post.aiGeneratedSummary ?? "";

  return {
    id: post.id,
    orgId: post.team.orgId,
    teamId: post.teamId,
    title: post.title,
    titleMarkdown: yield* convertToMarkdown("title", title),
    titleWithoutMarkdown: yield* convertToText("title", title),
    content: post.content,
    contentMarkdown: yield* convertToMarkdown("posts", content),
    contentWithoutMarkdown: yield* convertToText("posts", content),
    summary,
    summaryWithoutMarkdown: removeMarkdown(summary),
    betterTitle: post.aiGeneratedTitle ?? "",
    authorFirstName: firstName,
    authorLastName: lastName,
    authorEmail: post.author.user.email,
    authorAvatar: yield* getFileIfKey({ key: post.author.user.image }),
    authorSubtitle: post.author.subtitle ?? undefined,
    createdAt: Math.floor(post.createdAt.getTime() / 1000),
    teamSlug: post.team.slug,
    teamEmoji: post.team.emoji,
    teamName: post.team.name,
  };
});

export const loadPostDocument = Effect.fn("meilisearch.loadPostDocument")(function* (
  postId: string,
) {
  const db = yield* PrismaService;

  const post = yield* db.teamMessageBoardPost
    .findUnique({ where: { id: postId }, include: POST_SEARCH_INCLUDE })
    .pipe(Effect.map(Option.fromNullable));

  return yield* Option.match(post, {
    onNone: () => Effect.succeed(Option.none()),
    onSome: (value) => buildPostDocument(value).pipe(Effect.map(Option.some)),
  });
});
