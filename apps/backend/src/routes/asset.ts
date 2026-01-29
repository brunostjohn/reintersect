import { t, redirect } from "elysia";
import { createElysia } from "./elysia";
import { getFile } from "@/fs";
import { db } from "@/db";

const memberHasAccessToBanner = async (memberId: string, bannerId: string) => {
  const result = await db.teamMember.findFirst({
    where: {
      memberId,
      team: {
        image: bannerId,
      },
    },
  });
  return result !== null;
};

export const assetHandle = createElysia({
  detail: { tags: ["Asset"] },
  guardOrg: true,
  guardUser: true,
}).get(
  "/asset/:type/*",
  async ({ params: { type, "*": assetId }, member: { id: memberId } }) => {
    const hasAccess = await memberHasAccessToBanner(memberId, assetId);

    if (!hasAccess) {
      return new Response("You do not have access to this banner", { status: 403 });
    }

    const assetUrl = await getFile({ key: assetId, cdn: "aphrodite" });

    if (!assetUrl) {
      return new Response("Asset not found", { status: 404 });
    }
    return redirect(assetUrl);
  },
  {
    params: t.Object({
      type: t.Union([t.Literal("banner")]),
      "*": t.String(),
    }),
    detail: {
      description: "Get an asset",
    },
  }
);
