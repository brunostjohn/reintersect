import { t } from "elysia";
import { auth } from "@/auth";
import { createElysia } from "./elysia";
import { db } from "@/db";

export const workspaceHandle = createElysia({ guardOrg: true, guardUser: true }).get(
  "/workspace/members",
  async ({ request: { headers }, member, query: { limit, page } }) => {
    const { success } = await auth.api.hasPermission({
      headers,
      body: { permission: { member: ["read"] } },
    });
    if (!success) {
      throw new Error("Unauthorized");
    }

    const members = await db.member.findMany({
      where: {
        organizationId: member.organizationId,
      },
      skip: (page - 1) * limit,
      take: limit,
      orderBy: {
        createdAt: "desc",
      },
      include: {
        user: true,
      },
    });

    return members;
  },
  {
    query: t.Object({
      page: t.Number({ default: 1 }),
      limit: t.Number({ default: 10 }),
    }),
  }
);
