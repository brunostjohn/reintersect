import { t } from "elysia";
import Stripe from "stripe";
import { db } from "@/db";
import { createElysia } from "./elysia";
import { getFile } from "@/fs";
import { auth } from "@/auth";
import { genOrgSlug, uploadOrgImage } from "@/utils";
import { stripe } from "@/stripe";

export const orgHandle = createElysia({ guardOrg: false, guardUser: true })
  .get("/organisations", async ({ user, org }) => {
    const orgs = await db.organization.findMany({
      where: {
        members: {
          some: { userId: user.id },
        },
      },
      orderBy: {
        createdAt: "asc",
      },
    });

    return orgs.map(({ id, logo, ...rest }) => ({
      // @ts-expect-error - i can't be fucked to type this properly but it works
      active: id === org?.id,
      id,
      ...rest,
      logoUrl: logo ? getFile({ key: logo }) : null,
    }));
  })
  .use(
    createElysia({ guardOrg: true, guardUser: true })
      .patch(
        "/organisation",
        async ({ request: { headers }, body: { name, logo }, org: { id: orgId } }) => {
          const { success } = await auth.api.hasPermission({
            headers,
            body: {
              permission: {
                organization: ["update"],
              },
            },
          });
          if (!success) {
            throw new Error("Unauthorized");
          }

          const logoUrl = logo ? await uploadOrgImage(logo, orgId) : undefined;

          const org = await db.organization.update({
            where: { id: orgId },
            data: { name, logo: logoUrl },
          });

          if (name) {
            const slug = await genOrgSlug(name, orgId);
            await db.organization.update({
              where: { id: orgId },
              data: { slug },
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
      .get(
        "/organisation/billing",
        async ({ org: { id: orgId }, stripeCustomerId, request: { headers } }) => {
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
            throw new Error("Unauthorized");
          }

          const plan = await auth.api.listActiveSubscriptions({
            query: {
              referenceId: orgId,
            },
            headers,
          });
          console.log(plan);

          if (plan.length === 0) {
            return null;
          }
        }
      )
  );

// eslint-disable-next-line camelcase
const addressSort = ({ city, country, line1, line2, postal_code, state }: Stripe.Address) =>
  [
    line1,
    line2,
    city,
    state,
    // eslint-disable-next-line camelcase
    postal_code,
    country,
  ].filter(Boolean);
