import { db } from "@/db";
import { appUrl } from "@/utils";
import { workflow } from "@novu/framework/sveltekit";
import { z } from "zod";

export const newCircleAdminWorkflow = workflow(
  "new-circle-admin",
  async ({ step, payload: { tenantId, circleId } }) => {
    await step.inApp("notify-new-circle-admin", async () => {
      const { result: team } = await db.team.findUnique({
        where: {
          id: circleId,
          orgId: tenantId,
        },
      });

      if (!team) {
        throw new Error("Team not found");
      }

      return {
        subject: `You are now an admin of ${team.emoji}${team.name}.`,
        body: `You can now manage conversations, members, and settings for ${team.emoji}${team.name}.`,
        redirect: {
          url: `${appUrl}/circles/${team.slug}`,
        },
        data: {
          circleId,
          workflow: "new-circle-admin",
          tags: ["circles"],
        },
      };
    });
  },
  {
    tags: ["circles"],
    payloadSchema: z.object({
      tenantId: z.string(),
      circleId: z.string(),
    }),
    name: "New Circle Admin",
    description: "Notify user being made admin of a circle that they are now an admin",
  }
);
