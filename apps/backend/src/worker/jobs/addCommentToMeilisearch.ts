import { createJob } from "./lib";
import { z } from "zod";
import { db } from "@/db";
import { getMeiliIndex } from "@/meilisearch";
import { JsonValue } from "@reintersect/database";
import { convertToMarkdown } from "@/markdownConvert";
import { JSONContent } from "@tiptap/core";
import removeMarkdown from "remove-markdown";
import { getFile } from "@/fs";
import assert from "assert";

export const addCommentToMeilisearchJob = createJob({
  id: "add-comment-to-meilisearch",
  payload: z.object({
    commentId: z.string(),
  }),
  run: async ({ commentId }) => {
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
  },
});
