import { t } from "elysia";
import { createId } from "@paralleldrive/cuid2";
import { createElysia } from "./elysia";
import { db } from "@/db";
import { uploadFile } from "@/fs";
import { posthog } from "@/posthog";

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
}).patch(
  "/team/:slug",
  async ({ params: { slug }, body: { banner }, org, user }) => {
    const { result: team } = await db.team.findFirst({
      where: { ...teamWithSlugWhereUserIsAdminOrOwner(slug, user, org) },
    });
    if (!team) return new Response("Team not found", { status: 404 });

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

      await db.team.update({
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
);
