import { JsonValue } from "@reintersect/database";
import { db } from "../../src/db";
import { convertToMarkdown } from "../../src/markdownConvert";
import assert from "assert";
import removeMarkdown from "remove-markdown";
import { getFile } from "../../src/fs";
import { getMeiliIndex } from "../../src/meilisearch";
import { JSONContent } from "@tiptap/core";
import { RetryableError } from "workflow";

export async function findComment(commentId: string) {
  "use step";

  const { result: comment } = await db.teamMessageBoardPostComment.findUniqueOrThrow({
    where: { id: commentId },
    include: {
      post: {
        include: { team: true },
      },
      author: {
        include: {
          user: true,
        },
      },
    },
  });

  assert(comment.author.user.firstName, "Author first name is required");
  assert(comment.author.user.lastName, "Author last name is required");

  try {
    assert(comment.post.aiGeneratedSummary, "Post ai generated summary is required");
  } catch {
    throw new RetryableError("Post ai generated summary is required", {
      retryAfter: "1 minute",
    });
  }

  return comment;
}

export async function addComment(
  commentId: string,
  comment: Awaited<ReturnType<typeof findComment>>
) {
  "use step";

  assert(comment.author.user.firstName, "Author first name is required");
  assert(comment.author.user.lastName, "Author last name is required");
  assert(comment.post.aiGeneratedSummary, "Post ai generated summary is required");

  await getMeiliIndex("comments").addDocuments(
    [
      {
        id: commentId,
        orgId: comment.post.team.orgId,
        teamId: comment.post.team.id,
        teamSlug: comment.post.team.slug,
        teamEmoji: comment.post.team.emoji,
        teamName: comment.post.team.name,
        postId: comment.postId,
        createdAt: Math.floor(new Date(Date.now()).getTime() / 1000),
        content: comment.content as JsonValue,
        contentMarkdown: convertToMarkdown(comment.content as JSONContent, "comments"),
        contentWithoutMarkdown: removeMarkdown(
          convertToMarkdown(comment.content as JSONContent, "comments")
        ),
        authorFirstName: comment.author.user.firstName,
        authorLastName: comment.author.user.lastName,
        authorEmail: comment.author.user.email,
        authorAvatar: getFile({ key: comment.author.user.image }),
        authorSubtitle: comment.author.subtitle ?? undefined,
        repliesToPostId: comment.postId,
        repliesToPostTitleMarkdown: convertToMarkdown(comment.post.title as JSONContent, "title"),
        repliesToPostSummaryMarkdown: comment.post.aiGeneratedSummary,
      },
    ],
    {
      primaryKey: "id",
    }
  );
}
