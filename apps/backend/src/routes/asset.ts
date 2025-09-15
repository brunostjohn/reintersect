import { t, redirect, error } from "elysia";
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
    console.log("hasAccess", hasAccess);
    if (!hasAccess) {
      return error(403, "You do not have access to this banner");
    }

    const assetUrl = getFile({ key: assetId, cdn: "aphrodite" });

    if (!assetUrl) {
      return error(404, "Asset not found");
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
