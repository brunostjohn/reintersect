import { t } from "elysia";
import { auth } from "@/auth";
import { createElysia } from "./elysia";
import { db } from "@/db";
import { getFile } from "@/fs";

export const workspaceHandle = createElysia({ guardOrg: true, guardUser: true }).get(
  "/workspace/members",
  async ({ request: { headers }, member, query: { limit, page, search } }) => {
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
        user: search ? { email: { contains: search, mode: "insensitive" } } : undefined,
        deactivated: false,
      },
      skip: (page - 1) * limit,
      take: limit + 1,
      orderBy: {
        createdAt: "desc",
      },
      include: {
        user: true,
      },
    });

    return {
      members: members
        .map((member) => ({
          ...member,
          user: {
            ...member.user,
            imageUrl: member.user.image ? getFile({ key: member.user.image }) : null,
          },
        }))
        .slice(0, limit),
      hasNext: members.length === limit,
    };
  },
  {
    query: t.Object({
      page: t.Number({ default: 1 }),
      limit: t.Number({ default: 10 }),
      search: t.Optional(t.String()),
    }),
  }
);
