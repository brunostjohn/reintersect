import { t } from "elysia";
import { db } from "@/db";
import { createElysia } from "./elysia";
import { getFile } from "@/fs";
import { auth } from "@/auth";
import { genOrgSlug, uploadOrgImage, validatePaid } from "@/utils";
import { posthog } from "@/posthog";

export const orgHandle = createElysia({
  guardOrg: false,
  guardUser: true,
  detail: { tags: ["Organisations"] },
})
  .get(
    "/organisations",
    async ({ user, org }) => {
      const { result: orgs } = await db.organization.findMany({
        where: {
          members: {
            some: { userId: user.id },
          },
        },
        orderBy: {
          createdAt: "asc",
        },
        cache: {
          key: `reintersect::orgsForUser::${user.id}`,
          ttl: 30,
        },
      });

      return await Promise.all(
        orgs.map(async ({ id, logo, ...rest }) => ({
          active: id === ((org as unknown as { id?: string })?.id as string),
          id,
          ...rest,
          logoUrl: await getFile({ key: logo }),
        }))
      );
    },
    {
      detail: { summary: "Returns a list of organisations for the user" },
    }
  )
  .use(
    createElysia({ guardOrg: true, guardUser: true, detail: { tags: ["Organisations"] } }).patch(
      "/organisation",
      async ({ request: { headers }, body: { name, logo }, org: { id: orgId }, user }) => {
        const unpaid = await validatePaid(orgId);
        if (unpaid) return unpaid;

        const { success } = await auth.api.hasPermission({
          headers,
          body: {
            permission: {
              organization: ["update"],
            },
          },
        });
        if (!success) {
          return new Response("Unauthorized", { status: 401 });
        }

        const logoUrl = logo ? await uploadOrgImage(logo, orgId) : undefined;

        if (logoUrl) {
          posthog.capture({
            distinctId: user.id,
            event: "org_image_updated",
            groups: {
              company: orgId,
            },
          });
        }

        const { result: org } = await db.organization.update({
          where: { id: orgId },
          data: { name, logo: logoUrl },
          uncache: {
            uncacheKeys: [
              `reintersect::orgsForUser::${user.id}`,
              `reintersect::orgForUser::${orgId}::*`,
            ],
            hasPattern: true,
          },
        });

        if (name) {
          const slug = await genOrgSlug(name, orgId);
          await db.organization.update({
            where: { id: orgId },
            data: { slug },
            uncache: {
              uncacheKeys: [
                `reintersect::orgsForUser::${user.id}`,
                `reintersect::orgForUser::${orgId}::*`,
              ],
              hasPattern: true,
            },
          });

          posthog.capture({
            distinctId: user.id,
            event: "org_name_updated",
            groups: {
              company: orgId,
            },
          });
        }

        return {
          ...org,
          logoUrl: logoUrl ? await getFile({ key: logoUrl }) : null,
        };
      },
      {
        body: t.Object({
          name: t.Optional(t.String()),
          logo: t.Optional(t.File()),
        }),
      }
    )
  );
