import type { JSONContent } from "@tiptap/core";
import { PrismaService } from "@reintersect/database";
import { MeilisearchService, S3Service } from "@reintersect/effect/services";
import { assert } from "@reintersect/effect/utils";
import { convertToMarkdown, convertToText } from "@reintersect/tiptap/utils";
import { Effect, Schema } from "effect";
import removeMarkdown from "remove-markdown";
import { createJob } from "@/lib/jobs";

export const ReindexPostInMeilisearch = createJob({
  id: "reindex-post-in-meilisearch",
  payload: Schema.Struct({
    postId: Schema.String,
  }),
  run: Effect.fn("ReindexPostInMeilisearchJob.run")(function* ({ postId }) {
    const db = yield* PrismaService;
    const meilisearch = yield* MeilisearchService;
    const { getFileIfKey } = yield* S3Service;

    yield* Effect.annotateCurrentSpan({ postId });

    const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({
      where: { id: postId },
      include: {
        author: {
          include: {
            user: true,
          },
        },
        team: true,
      },
    });

    yield* Effect.annotateCurrentSpan({ post });

    const { content, title } = post;
    const contentMarkdown = yield* convertToMarkdown("posts", content as JSONContent);
    const titleMarkdown = yield* convertToMarkdown("title", title as JSONContent);

    yield* assert(post.author.user.firstName, "Author first name is required");
    yield* assert(post.author.user.lastName, "Author last name is required");
    yield* assert(post.author.user.email, "Author email is required");

    const task = yield* meilisearch.posts.addDocument({
      id: postId,
      orgId: post.team.orgId,
      teamId: post.teamId,
      title: post.title,
      titleMarkdown,
      titleWithoutMarkdown: yield* convertToText("title", title as JSONContent),
      content: post.content,
      contentMarkdown,
      contentWithoutMarkdown: yield* convertToText("posts", content as JSONContent),
      summary: post.aiGeneratedSummary ?? "",
      summaryWithoutMarkdown: post.aiGeneratedSummary
        ? removeMarkdown(post.aiGeneratedSummary)
        : "",
      betterTitle: post.aiGeneratedTitle ?? "",
      authorFirstName: post.author.user.firstName!,
      authorLastName: post.author.user.lastName!,
      authorEmail: post.author.user.email,
      authorAvatar: yield* getFileIfKey({ key: post.author.user.image }),
      authorSubtitle: post.author.subtitle ?? undefined,
      createdAt: Math.floor(new Date(post.createdAt).getTime() / 1000),
      teamSlug: post.team.slug,
      teamEmoji: post.team.emoji,
      teamName: post.team.name,
    });

    yield* Effect.logTrace(task, "Reindexed post in MeiliSearch");
    yield* Effect.annotateCurrentSpan({ task });
  }),
});
