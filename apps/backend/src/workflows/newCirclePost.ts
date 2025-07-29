import { db } from "@/db";
import { appUrl } from "@/utils";
import { workflow } from "@novu/framework/sveltekit";
import { z } from "zod";

export const newCirclePostWorkflow = workflow(
  "new-circle-post",
  async ({ step, payload: { postId, teamId, tenantId } }) => {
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
      },
    });

    if (!post) {
      throw new Error("Post not found");
    }

    if (!post.aiGeneratedSummary) {
      throw new Error("Post has no AI generated summary");
    }

    await step.inApp("notify-circle-members", async () => ({
      subject: `New conversation in ${post.team.emoji}${post.team.name}`,
      body: post.aiGeneratedSummary!,
      redirect: {
        target: "_blank",
        url: `${appUrl}/circles/${post.team.slug}/messageBoard/${post.id}`,
      },
    }));
  },
  {
    tags: ["circles"],
    payloadSchema: z.object({
      tenantId: z.string(),
      postId: z.string(),
      teamId: z.string(),
    }),
  }
);
