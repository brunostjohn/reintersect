import { t, error } from "elysia";
import { createElysia } from "./elysia";
import { db } from "@/db";
import { getFile } from "@/fs";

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

export const teamHandle = createElysia({
  detail: { tags: ["Team"] },
  guardOrg: true,
  guardUser: true,
})
  .get(
    "/team/checkSlug/:slug",
    async ({ params: { slug }, org }) => {
      const slugCount = await db.team.count({
        where: {
          slug,
          orgId: org.id,
        },
      });

      return slugCount < 1;
    },
    {
      params: t.Object({ slug: t.String() }),
    }
  )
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
  .get(
    "/team/:slug",
    async ({ params: { slug }, org, user }) => {
      // filter out current user
      const team = await db.team.findFirst({
        where: {
          slug,
          ...userBelongingToOrg(user, org),
        },
        include: {
          members: {
            take: 5,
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

      const memberCount = await db.member.count({
        where: {
          teamId: team?.id,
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

      return { ...team, members, memberCount: memberCountNew };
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
          maxLength: 2,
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
