import { t } from "elysia";
import slugify from "slugify";
import { db } from "@/db";
import { createElysia } from "./elysia";
import { getFile } from "@/fs";
import { auth } from "@/auth";
import { uploadOrgImage } from "@/utils";

const genOrgSlug = async (name: string, id: string, attempts = 0) => {
  const slugMaybe = slugify(name, {
    lower: true,
    remove: /[^a-zA-Z0-9\d:]/g,
  });

  const slugAttempts = `${slugMaybe}-${attempts}`;

  const slug = await db.organization.findFirst({
    where: {
      slug: attempts > 0 ? slugAttempts : slugMaybe,
    },
    select: {
      slug: true,
      id: true,
    },
  });

  if (slug && slug.id !== id) {
    return genOrgSlug(name, id, attempts + 1);
  }

  return attempts > 0 ? slugAttempts : slugMaybe;
};

export const orgHandle = createElysia({ guardOrg: true, guardUser: true })
  .get("/organisations", async ({ user, org: { id: orgId } }) => {
    const orgs = await db.organization.findMany({
      where: {
        members: {
          some: { userId: user.id },
        },
      },
    });

    return orgs.map(({ id, logo, ...rest }) => ({
      active: id === orgId,
      id,
      ...rest,
      logoUrl: logo ? getFile({ key: logo }) : null,
    }));
  })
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
  );
