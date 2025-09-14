import { t, error } from "elysia";
import { createId } from "@paralleldrive/cuid2";
import { createElysia } from "./elysia";
import { db } from "@/db";
import { getFile, uploadFile } from "@/fs";
import { posthog } from "@/posthog";
import { TeamRole } from "@reintersect/database";
import { novu } from "@/novu";
import { createNewCirclePostTopicKey } from "@/notifications";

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
    "/team/checkSlug/:slug",
    async ({ params: { slug }, org: { id: orgId } }) => {
      const { result: team } = await db.team.findFirst({
        where: { slug, orgId },
      });

      return !team;
    },
    {
      params: t.Object({
        slug: t.String(),
      }),
    }
  )
  .get(
    "/team",
    async ({ org, user }) => {
      const { result: teams } = await db.team.findMany({
        where: {
          ...userBelongingToOrg(user, org),
        },
        cache: {
          key: `reintersect::teamsForOrgAndUser::${org.id}::${user.id}`,
          ttl: 30,
        },
      });

      return teams;
    },
    {
      detail: {
        description: "Get all teams",
      },
    }
  )
  .patch(
    "/team/:slug",
    async ({ params: { slug }, body: { banner }, org, user }) => {
      const { result: team } = await db.team.findFirst({
        where: { ...teamWithSlugWhereUserIsAdminOrOwner(slug, user, org) },
      });
      if (!team) return error(404, "Team not found");

      if (banner) {
        posthog.capture({
          distinctId: user.id,
          event: "team_banner_updated",
          groups: {
            company: org.id,
            team: slug,
          },
        });
        const key = `${team.id}/banner/${createId()}`;
        await uploadFile({
          key,
          bucket: "aphrodite",
          file: await banner.arrayBuffer(),
        });

        const { result: updatedTeam } = await db.team.update({
          where: { id: team.id },
          data: { image: key },
          uncache: {
            uncacheKeys: [
              `reintersect::teamsForOrgAndUser::${org.id}::${user.id}`,
              `reintersect::team::${slug}`,
              `reintersect::teamMemberCount::${slug}`,
              `reintersect::team::generalView::${slug}`,
            ],
            hasPattern: false,
          },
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
      const { result: team } = await db.team.findFirst({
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

      await db.team.delete({
        where: { id: team.id },
        uncache: {
          uncacheKeys: [
            `reintersect::teamsForOrgAndUser::${org.id}::${user.id}`,
            `reintersect::team::${slug}`,

            `reintersect::teamMemberCount::${slug}`,
          ],
          hasPattern: false,
        },
      });

      await novu.topics.delete(
        createNewCirclePostTopicKey(org.id, team.id),
        createNewCirclePostTopicKey(org.id, team.id)
      );

      posthog.capture({
        distinctId: user.id,
        event: "team_deleted",
        groups: {
          company: org.id,
          team: slug,
        },
      });

      return { success: true };
    },
    {
      params: t.Object({ slug: t.String() }),
    }
  )
  .get(
    "/team/:slug/members",
    async ({ params: { slug }, org, user, query: { page, search, limit } }) => {
      const { result: team } = await db.team.findFirst({
        where: { ...teamWithSlugWhereUserIsAdminOrOwner(slug, user, org) },
        cache: {
          key: `reintersect::team::${slug}`,
          ttl: 30,
        },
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
        cache: {
          key: `reintersect::teamMembers::${slug}::${page}::${search}::${limit}`,
          ttl: 30,
        },
      });

      return {
        members: members.result.map((member) => ({
          ...member,
          user: {
            ...member.member.user,
            imageUrl: member.member.user.image ? getFile({ key: member.member.user.image }) : null,
          },
        })),
        hasNext: members.result.length === limit + 1,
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
      const { result: team } = await db.team.findFirst({
        where: { ...teamWithSlugWhereUserIsAdminOrOwner(slug, user, org) },
      });

      if (!team) return error(404, "Team not found");

      await db.teamMember.update({
        where: { id: teamMemberId },
        data: { role },
        uncache: {
          uncacheKeys: [
            `reintersect::team::${slug}`,
            `reintersect::teamMembers::${slug}::*`,
            `reintersect::teamMemberCount::${slug}`,
            `reintersect::team::generalView::${slug}`,
          ],
          hasPattern: true,
        },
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
      const { result: team } = await db.team.findFirst({
        where: { ...teamWithSlugWhereUserIsAdminOrOwner(slug, user, org) },
      });

      if (!team) return error(404, "Team not found");

      const { result: member } = await db.teamMember.findFirst({
        where: {
          teamId: team.id,
          memberId,
        },
      });

      if (member && !member.disabled) return error(400, "Member already in team");

      if (member && member.disabled) {
        posthog.capture({
          distinctId: user.id,
          event: "team_member_reactivated",
          groups: {
            company: org.id,
            team: slug,
          },
        });

        await db.teamMember.update({
          where: { id: member.id },
          data: { disabled: false },
          uncache: {
            uncacheKeys: [
              `reintersect::team::${slug}`,
              `reintersect::teamMembers::${slug}::*`,
              `reintersect::teamMemberCount::${slug}`,
              `reintersect::team::generalView::${slug}`,
            ],
            hasPattern: true,
          },
        });

        return { success: true };
      }

      posthog.capture({
        distinctId: user.id,
        event: "team_member_added",
        groups: {
          company: org.id,
          team: slug,
        },
      });

      await db.teamMember.create({
        data: {
          teamId: team.id,
          memberId,
          role: "Member",
        },
        uncache: {
          uncacheKeys: [
            `reintersect::team::${slug}`,
            `reintersect::teamMembers::${slug}::*`,
            `reintersect::teamMemberCount::${slug}`,
            `reintersect::team::generalView::${slug}`,
          ],
          hasPattern: true,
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
      const { result: team } = await db.team.findFirst({
        where: { ...teamWithSlugWhereUserIsAdminOrOwner(slug, user, org) },
      });

      if (!team) return error(404, "Team not found");

      await db.teamMember.update({
        where: { id: teamMemberId },
        data: { disabled: true },
        uncache: {
          uncacheKeys: [
            `reintersect::team::${slug}`,
            `reintersect::teamMembers::${slug}::*`,
            `reintersect::teamMemberCount::${slug}`,
            `reintersect::team::generalView::${slug}`,
          ],
          hasPattern: true,
        },
      });

      posthog.capture({
        distinctId: user.id,
        event: "team_member_removed",
        groups: {
          company: org.id,
          team: slug,
        },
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
      const { result: team } = await db.team.findFirst({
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
        cache: {
          key: `reintersect::team::generalView::${slug}`,
          ttl: 30,
        },
      });

      const { result: memberCount } = await db.teamMember.count({
        where: {
          teamId: team?.id,
          disabled: false,
        },
        cache: {
          key: `reintersect::teamMemberCount::${slug}`,
          ttl: 30,
        },
      });

      const members = team?.members
        ?.filter((member) => member.member.userId !== user.id)
        ?.map((member) => ({
          ...member,
          user: {
            ...member.member.user,
            imageUrl: member.member.user.image ? getFile({ key: member.member.user.image }) : null,
          },
        }));
      const memberCountNew = memberCount - 1;

      if (!team) return error(404, "Team not found");

      const { result: meMember } = await db.teamMember.findFirst({
        where: {
          memberId: member.id,
          teamId: team.id,
        },
        cache: {
          key: `reintersect::teamMember::${member.id}::${slug}`,
          ttl: 30,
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
    "/team/:slug/subscription",
    async ({ params: { slug }, org, member }) => {
      const { result: teamMember } = await db.teamMember.findFirst({
        where: {
          team: {
            slug,
            orgId: org.id,
          },
          memberId: member.id,
        },
      });

      if (!teamMember) return error(404, "Team not found");

      await novu.topics.subscriptions.create(
        {
          subscriberIds: [member.id],
        },
        createNewCirclePostTopicKey(org.id, teamMember.teamId)
      );

      await db.teamMember.update({
        where: { id: teamMember.id },
        data: { subscribed: true },
      });

      return { success: true };
    },
    {
      params: t.Object({
        slug: t.String(),
      }),
    }
  )
  .delete(
    "/team/:slug/subscription",
    async ({ params: { slug }, org, member }) => {
      const { result: teamMember } = await db.teamMember.findFirst({
        where: {
          team: {
            slug,
            orgId: org.id,
          },
          memberId: member.id,
        },
      });

      if (!teamMember) return error(404, "Team not found");

      await novu.topics.subscriptions.delete(
        {
          subscriberIds: [member.id],
        },
        createNewCirclePostTopicKey(org.id, teamMember.teamId)
      );

      await db.teamMember.update({
        where: { id: teamMember.id },
        data: { subscribed: false },
      });

      return { success: true };
    },
    {
      params: t.Object({
        slug: t.String(),
      }),
    }
  )
  .get(
    "/team/:slug/subscription",
    async ({ params: { slug }, org, member, user }) => {
      const { result: teamMember } = await db.teamMember.findFirst({
        where: {
          team: {
            slug,
            orgId: org.id,
          },
          memberId: member.id,
        },
      });

      if (!teamMember) return error(404, "Team not found");

      return teamMember?.subscribed;
    },
    {
      params: t.Object({
        slug: t.String(),
      }),
    }
  )
  .post(
    "/team",
    async ({ body: { slug, name, emoji }, org, member, user }) => {
      // check if slug is available
      const { result: slugCount } = await db.team.count({
        where: {
          slug,
        },
      });

      if (slugCount > 0) {
        return error(400, "Slug already exists");
      }

      const { result: team } = await db.team.create({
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
        uncache: {
          uncacheKeys: [`reintersect::teamsForOrgAndUser::${org.id}::*`],
          hasPattern: true,
        },
      });

      await novu.topics.create(
        {
          key: createNewCirclePostTopicKey(org.id, team.id),
          name: team.name,
        },
        createNewCirclePostTopicKey(org.id, team.id)
      );

      posthog.capture({
        distinctId: user.id,
        event: "team_created",
        groups: {
          company: org.id,
          team: slug,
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
  )
  .get(
    "/team/:slug/banner",
    async ({ params: { slug }, member: { id: memberId } }) => {
      const { result: teamMember } = await db.teamMember.findFirst({
        where: {
          team: {
            slug,
          },
          memberId: memberId,
        },
        include: {
          team: true,
        },
      });

      if (!teamMember) {
        return error(403, "You are not a member of this team, or the team does not exist");
      }

      const bannerKey = teamMember.team.image;
      if (!bannerKey) {
        return error(404, "Team has no banner image");
      }

      const url = getFile({
        key: bannerKey,
        cdn: "aphrodite",
        expireIn: 60 * 60 * 24 * 30, // 30 days
      });

      return { url };
    },
    {
      params: t.Object({
        slug: t.String(),
      }),
      response: {
        200: t.Object({
          url: t.String(),
        }),
        404: t.String(),
      },
      detail: {
        description: "Get the banner image for a team",
      },
    }
  );
