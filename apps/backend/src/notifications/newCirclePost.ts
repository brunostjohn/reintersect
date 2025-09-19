import { db } from "@/db";
import { getFile } from "@/fs";
import { appUrl } from "@/utils";
import { workflow } from "@novu/framework/sveltekit";
import { z } from "zod";

export const createNewCirclePostTopicKey = (tenantId: string, teamId: string) =>
  `org::${tenantId}::circle::${teamId}`;

export const NEW_CIRCLE_POST_WORKFLOW_ID = "new-circle-post";

export const newCirclePostWorkflow = workflow(
  NEW_CIRCLE_POST_WORKFLOW_ID,
  async ({ step, payload: { postId, teamId, tenantId } }) => {
    await step.inApp("notify-circle-members", async () => {
      const { result: post } = await db.teamMessageBoardPost.findFirst({
        where: {
          id: postId,
          teamId,
          team: {
            orgId: tenantId,
          },
        },
        include: {
          team: true,
          author: {
            select: { user: { select: { image: true } } },
          },
        },
      });

      if (!post) {
        throw new Error("Post not found");
      }

      if (!post.aiGeneratedSummary) {
        throw new Error("Post has no AI generated summary");
      }

      return {
        subject: `New conversation in ${post.team.emoji}${post.team.name}.`,
        body: post.aiGeneratedSummary!,
        avatar: post.author.user.image ? getFile({ key: post.author.user.image }) : undefined,
        redirect: {
          target: "_self",
          url: `${appUrl}/circles/${post.team.slug}/conversation/${post.id}`,
        },
        data: {
          circleId: post.team.id,
          workflow: "new-circle-post",
          tags: ["circles"],
          circleName: post.team.name,
          circleEmoji: post.team.emoji,
        },
      };
    });
  },
  {
    tags: ["circles"],
    payloadSchema: z.object({
      tenantId: z.string(),
      postId: z.string(),
      teamId: z.string(),
    }),
    name: "New Circle Post",
    description: "Notify circle subscribers when a new post is created",
  }
);
