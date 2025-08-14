import { db } from "@/db";
import { renderNewOrgAdminEmail } from "@/emails";
import { appUrl } from "@/utils";
import { workflow } from "@novu/framework/sveltekit";
import { z } from "zod";

export const newWorkspaceAdminWorkflow = workflow(
  "new-workspace-admin",
  async ({ step, payload: { tenantId } }) => {
    const { seen: seenInApp } = await step.inApp("notify-new-workspace-admin", async () => {
      const { result: org } = await db.organization.findUnique({
        where: { id: tenantId },
      });

      if (!org) {
        throw new Error("Organization not found");
      }
      return {
        subject: `You are now an admin of ${org.name}.`,
        body: `You can now manage circles, members, and settings for ${org.name}.`,
        redirect: {
          url: `${appUrl}/?selectOrg=${org.id}`,
        },
        data: {
          workflow: "new-workspace-admin",
          tags: ["workspace"],
        },
      };
    });

    await step.delay("wait-for-user-to-read", async () => ({
      unit: "hours",
      amount: 6,
    }));

    await step.email(
      "send-new-org-admin-email",
      async () => {
        const { result: org } = await db.organization.findUnique({
          where: { id: tenantId },
        });

        if (!org) {
          throw new Error("Organization not found");
        }
        return {
          subject: `You are now an admin of ${org.name}.`,
          body: await renderNewOrgAdminEmail(`${appUrl}/?selectOrg=${org.id}`, org.name),
        };
      },
      {
        skip: () => seenInApp,
      }
    );
  },
  {
    tags: ["workspace"],
    payloadSchema: z.object({
      tenantId: z.string(),
    }),
    name: "New Workspace Admin",
    description: "Notify user being made admin of a workspace",
  }
);
