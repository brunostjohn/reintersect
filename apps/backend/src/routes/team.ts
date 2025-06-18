import { t, error } from "elysia";
import { createId } from "@paralleldrive/cuid2";
import { TeamRole } from "@reintersect/database/generatedClient/client";
import { createElysia } from "./elysia";
import { db } from "@/db";
import { getFile, uploadFile } from "@/fs";

const userBelongingToOrg = (user: { id: string }, org?: { id: string }) => ({
  orgId: org?.id,
  members: {
    some: {
      member: {
        userId: user.id,
      },
    },
  },
});

const teamWithSlugWhereUserIsAdminOrOwner = (
  slug: string,
  user: { id: string },
  org: { id: string }
) => ({
  slug,
  orgId: org.id,
  members: {
    some: {
      role: { not: "Member" as const },
      member: {
        userId: user.id,
      },
    },
  },
});

export const teamHandle = createElysia({
  detail: { tags: ["Team"] },
  guardOrg: true,
  guardUser: true,
})
  .get(
    "/team",
    async ({ org, user }) => {
      const teams = await db.team.findMany({
        where: {
          ...userBelongingToOrg(user, org),
        },
      });

      return teams;
    },
    {
      response: {
        200: t.Array(
          t.Object({
            id: t.String(),
            slug: t.String(),
          })
        ),
      },
      detail: {
        description: "Get all teams",
      },
    }
  )
  .patch(
    "/team/:slug",
    async ({ params: { slug }, body: { banner }, org, user }) => {
      const team = await db.team.findFirst({
        where: { ...teamWithSlugWhereUserIsAdminOrOwner(slug, user, org) },
      });
      if (!team) return error(404, "Team not found");

      if (banner) {
        const key = `${team.id}/banner/${createId()}`;
        await uploadFile({
          key,
          bucket: "aphrodite",
          file: await banner.arrayBuffer(),
        });

        await db.team.update({
          where: { id: team.id },
          data: { image: key },
        });
      }

      return { success: true };
    },
    {
      params: t.Object({ slug: t.String() }),
      body: t.Object({
        banner: t.Optional(t.File()),
      }),
    }
  )
  .delete(
    "/team/:slug",
    async ({ params: { slug }, org, user }) => {
      const team = await db.team.findFirst({
        where: {
          slug,
          orgId: org.id,
          members: {
            some: {
              role: { not: "Member" },
              disabled: false,
              member: {
                userId: user.id,
              },
            },
          },
        },
      });

      if (!team) return error(404, "Team not found");

      await db.team.delete({ where: { id: team.id } });

      return { success: true };
    },
    {
      params: t.Object({ slug: t.String() }),
    }
  )
  .get(
    "/team/:slug/members",
    async ({ params: { slug }, org, user, query: { page, search, limit } }) => {
      const team = await db.team.findFirst({
        where: { ...teamWithSlugWhereUserIsAdminOrOwner(slug, user, org) },
      });

      if (!team) return error(404, "Team not found");

      const members = await db.teamMember.findMany({
        where: {
          team: {
            slug,
          },
          member: {
            user: {
              email: search ? { contains: search, mode: "insensitive" } : undefined,
            },
          },
          disabled: false,
        },
        skip: (page - 1) * limit,
        take: limit + 1,
        orderBy: {
          createdAt: "desc",
        },
        include: { member: { include: { user: true } } },
      });

      return {
        members: members.map((member) => ({
          ...member,
          user: {
            ...member.member.user,
            imageUrl: member.member.user.image ? getFile({ key: member.member.user.image }) : null,
          },
        })),
        hasNext: members.length === limit + 1,
      };
    },
    {
      params: t.Object({ slug: t.String() }),
      query: t.Object({
        page: t.Number({ default: 1 }),
        limit: t.Number({ default: 10 }),
        search: t.Optional(t.String()),
      }),
    }
  )
  .patch(
    "/team/:slug/members/:teamMemberId",
    async ({ params: { slug, teamMemberId }, body: { role }, org, user }) => {
      const team = await db.team.findFirst({
        where: { ...teamWithSlugWhereUserIsAdminOrOwner(slug, user, org) },
      });

      if (!team) return error(404, "Team not found");

      await db.teamMember.update({
        where: { id: teamMemberId },
        data: { role },
      });

      return { success: true };
    },
    {
      params: t.Object({ slug: t.String(), teamMemberId: t.String() }),
      body: t.Object({
        role: t.Enum(TeamRole),
      }),
    }
  )
  .post(
    "/team/:slug/members",
    async ({ params: { slug }, body: { memberId }, org, user }) => {
      const team = await db.team.findFirst({
        where: { ...teamWithSlugWhereUserIsAdminOrOwner(slug, user, org) },
      });

      if (!team) return error(404, "Team not found");

      const member = await db.teamMember.findFirst({
        where: {
          teamId: team.id,
          memberId,
        },
      });

      if (member && !member.disabled) return error(400, "Member already in team");

      if (member && member.disabled) {
        await db.teamMember.update({
          where: { id: member.id },
          data: { disabled: false },
        });

        return { success: true };
      }

      await db.teamMember.create({
        data: {
          teamId: team.id,
          memberId,
          role: "Member",
        },
      });

      return { success: true };
    },
    {
      params: t.Object({ slug: t.String() }),
      body: t.Object({
        memberId: t.String(),
      }),
    }
  )
  .delete(
    "/team/:slug/members/:teamMemberId",
    async ({ params: { slug, teamMemberId }, org, user }) => {
      const team = await db.team.findFirst({
        where: { ...teamWithSlugWhereUserIsAdminOrOwner(slug, user, org) },
      });

      if (!team) return error(404, "Team not found");

      await db.teamMember.update({
        where: { id: teamMemberId },
        data: { disabled: true },
      });

      return { success: true };
    },
    {
      params: t.Object({ slug: t.String(), teamMemberId: t.String() }),
    }
  )
  .get(
    "/team/:slug",
    async ({ params: { slug }, org, user, member }) => {
      // filter out current user
      const team = await db.team.findFirst({
        where: {
          slug,
          ...userBelongingToOrg(user, org),
        },
        include: {
          members: {
            take: 5,
            where: {
              disabled: false,
            },
            include: {
              member: {
                include: {
                  user: true,
                },
              },
            },
          },
        },
      });

      const memberCount = await db.teamMember.count({
        where: {
          teamId: team?.id,
          disabled: false,
        },
      });

      const members = team?.members
        .filter((member) => member.member.userId !== user.id)
        .map((member) => ({
          ...member,
          user: {
            ...member.member.user,
            imageUrl: member.member.user.image ? getFile({ key: member.member.user.image }) : null,
          },
        }));
      const memberCountNew = memberCount - 1;

      if (!team) return error(404, "Team not found");

      const meMember = await db.teamMember.findFirst({
        where: {
          memberId: member.id,
          teamId: team.id,
        },
      });

      return {
        ...team,
        imageUrl: team.image ? getFile({ key: team.image, cdn: "aphrodite" }) : null,
        members,
        memberCount: memberCountNew,
        myRole: meMember?.role,
      };
    },
    {
      params: t.Object({
        slug: t.String(),
      }),
      // response: {
      //   200: t.Object({
      //     id: t.String({ examples: ["cm7atnjnm00003b6wpthvip5u"] }),
      //     slug: t.String({ examples: ["acme-corp"] }),
      //     name: t.String({ examples: ["Acme Corp"] }),
      //     emoji: t.String({ examples: ["👥"] }),
      //   }),
      //   400: t.String(),
      //   404: t.String(),
      // },
      detail: {
        description: "Get a team by ID",
      },
    }
  )
  .post(
    "/team",
    async ({ body: { slug, name, emoji }, org, member }) => {
      // check if slug is available
      const slugCount = await db.team.count({
        where: {
          slug,
        },
      });

      if (slugCount > 0) {
        return error(400, "Slug already exists");
      }

      const team = await db.team.create({
        data: {
          slug,
          name,
          emoji,
          orgId: org.id,
          members: {
            create: {
              role: "Owner",
              member: {
                connect: {
                  id: member.id,
                },
              },
            },
          },
        },
      });

      return team;
    },
    {
      body: t.Object({
        slug: t.String({
          minLength: 1,
          examples: ["acme-corp"],
        }),
        emoji: t.String({
          minLength: 1,
          default: "👥",
          examples: ["👥", "👨‍👩‍👧‍👦", "👨‍👩‍👧‍👦", "👨‍👩‍👧‍👦"],
        }),
        name: t.String({
          minLength: 1,
          examples: ["Acme Corp"],
        }),
      }),
      response: {
        200: t.Object({
          id: t.String({
            examples: ["cm7atnjnm00003b6wpthvip5u"],
          }),
          slug: t.String({
            examples: ["acme-corp"],
          }),
          name: t.String({
            examples: ["Acme Corp"],
          }),
          emoji: t.String({ examples: ["👥", "👨‍👩‍👧‍👦", "👨‍👩‍👧‍👦", "👨‍👩‍👧‍👦"] }),
        }),
        400: t.String(),
      },
      detail: {
        description: "Create a new team",
      },
    }
  );
