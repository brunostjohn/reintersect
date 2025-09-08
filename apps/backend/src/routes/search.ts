import { t } from "elysia";
import { createElysia } from "./elysia";
import { db } from "@/db";
import { getFile } from "@/fs";

export const searchHandle = createElysia({
  guardUser: true,
  guardOrg: true,
  detail: { tags: ["Search"] },
}).get(
  "/search/people",
  async ({
    query: { search, cursor, limit, excludeMembersOfCircle, excludeInactive },
    org: { id: organizationId },
  }) => {
    const members = await searchMembers({
      search,
      cursor,
      limit,
      excludeMembersOfCircle,
      excludeInactive,
      organizationId,
    });

    return {
      members: members.slice(0, limit),
      hasNext: members.length === limit + 1,
      cursor: members.length === limit + 1 ? members[members.length - 1].id : undefined,
    };
  },
  {
    query: t.Object({
      search: t.String(),
      cursor: t.Optional(t.String()),
      limit: t.Number({ default: 10 }),
      excludeMembersOfCircle: t.Optional(t.String()),
      excludeInactive: t.Boolean({ default: true }),
    }),
  }
);

const searchMembers = async ({
  search,
  cursor,
  limit,
  excludeMembersOfCircle,
  excludeInactive,
  organizationId,
}: {
  search: string;
  cursor: string | undefined;
  limit: number | undefined;
  excludeMembersOfCircle: string | undefined;
  excludeInactive: boolean | undefined;
  organizationId: string;
}) =>
  (
    await db.member.findMany({
      where: {
        AND: [
          {
            user: {
              OR: search.split(" ").flatMap((word) => [
                {
                  firstName: {
                    startsWith: word,
                    mode: "insensitive" as const,
                  },
                },
                {
                  lastName: {
                    startsWith: word,
                    mode: "insensitive" as const,
                  },
                },
                {
                  email: {
                    startsWith: word,
                    mode: "insensitive" as const,
                  },
                },
              ]),
            },
          },
          {
            teamMember: excludeMembersOfCircle
              ? {
                  none: {
                    team: {
                      slug: excludeMembersOfCircle,
                    },
                    disabled: false,
                  },
                }
              : undefined,
          },
          {
            organizationId,
            deactivated: excludeInactive ? false : undefined,
          },
        ],
      },
      include: {
        user: true,
      },
      take: limit ? limit + 1 : undefined,
      cursor: cursor
        ? {
            id: cursor,
          }
        : undefined,
    })
  ).result.map((member) => ({
    ...member,
    user: {
      ...member.user,
      imageUrl: member.user.image ? getFile({ key: member.user.image }) : null,
    },
  }));
