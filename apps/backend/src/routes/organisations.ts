import { t } from "elysia";
import { db } from "@/db";
import { createElysia } from "./elysia";
import { getFile } from "@/fs";
import { auth } from "@/auth";
import { genOrgSlug, uploadOrgImage } from "@/utils";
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

      return orgs.map(({ id, logo, ...rest }) => ({
        active: id === ((org as unknown as { id?: string })?.id as string),
        id,
        ...rest,
        logoUrl: getFile({ key: logo }),
      }));
    },
    {
      detail: { summary: "Returns a list of organisations for the user" },
    }
  )
  .use(
    createElysia({ guardOrg: true, guardUser: true, detail: { tags: ["Organisations"] } })
      .patch(
        "/organisation",
        async ({ request: { headers }, body: { name, logo }, org: { id: orgId }, user }) => {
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
            logoUrl: logoUrl ? getFile({ key: logoUrl }) : null,
          };
        },
        {
          body: t.Object({
            name: t.Optional(t.String()),
            logo: t.Optional(t.File()),
          }),
        }
      )
      .get("/organisation/billing", async ({ org: { id: orgId }, request: { headers } }) => {
        const { success } = await auth.api.hasPermission({
          body: {
            organizationId: orgId,
            permission: {
              organization: ["update"],
            },
          },
          headers,
        });

        if (!success) {
          return new Response("Unauthorized", { status: 401 });
        }

        const plan = await auth.api.listActiveSubscriptions({
          query: {
            referenceId: orgId,
          },
          headers,
        });

        if (plan.length === 0) {
          return null;
        }
      })
  );

// const addressSort = ({ city, country, line1, line2, postal_code, state }: Stripe.Address) =>
//   [
//     line1,
//     line2,
//     city,
//     state,
//     // eslint-disable-next-line camelcase
//     postal_code,
//     country,
//   ].filter(Boolean);
