import { t, error } from "elysia";
import { createElysia } from "./elysia";
import { db } from "@/db";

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
      const team = await db.team.findFirst({
        where: {
          slug,
          ...userBelongingToOrg(user, org),
        },
      });

      if (!team) return error(404, "Team not found");

      return team;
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
    async ({ body: { slug, name, emoji }, org }) => {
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
        },
      });

      return team;
    },
    {
      body: t.Object({
        slug: t.String({
          minLength: 1,
          maxLength: 30,
          examples: ["acme-corp"],
        }),
        emoji: t.String({
          minLength: 1,
          maxLength: 1,
          default: "👥",
          examples: ["👥", "👨‍👩‍👧‍👦", "👨‍👩‍👧‍👦", "👨‍👩‍👧‍👦"],
        }),
        name: t.String({
          minLength: 1,
          maxLength: 50,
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
