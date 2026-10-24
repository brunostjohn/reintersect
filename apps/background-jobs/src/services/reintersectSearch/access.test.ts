import { teamAccessibleBy } from "@reintersect/database";
import { circleAgentReader } from "@reintersect/database/circleAgent";
import { describe, expect, it } from "vitest";
import { activeCircleWhere } from "#services/reintersectSearch/access";

const MEMBER_CIRCLES = {
  orgId: "org-1",
  teamMembers: {
    some: {
      disabled: false,
      memberId: "member-1",
      member: { deactivated: false, organizationId: "org-1", userId: "user-1" },
    },
  },
};

const READER_PUBLIC_CIRCLE = {
  visibility: "public",
  external: false,
  kind: "chat",
  OR: [
    { connectPeer: { is: null } },
    { connectPeer: { is: { status: { notIn: ["active", "paused"] } } } },
  ],
};

describe("activeCircleWhere", () => {
  it("keeps a person's circles on active membership", () => {
    expect(
      activeCircleWhere({ memberId: "member-1", orgId: "org-1", userId: "user-1" }),
    ).toStrictEqual(MEMBER_CIRCLES);
  });

  it("ignores a grant on a person's subject", () => {
    expect(
      activeCircleWhere({
        memberId: "member-1",
        orgId: "org-1",
        userId: "user-1",
        grantCircleId: "circle-private",
      }),
    ).toStrictEqual(MEMBER_CIRCLES);
  });

  it("limits the agent reader to public, internal, unconnected chat circles", () => {
    const reader = circleAgentReader({ orgId: "org-1" });

    expect(activeCircleWhere(reader)).toStrictEqual({ orgId: "org-1", OR: [READER_PUBLIC_CIRCLE] });
    expect(activeCircleWhere(reader)).toStrictEqual(teamAccessibleBy(reader));
  });

  it("adds the agent reader's granted circle", () => {
    const reader = circleAgentReader({ orgId: "org-1", grantCircleId: "circle-private" });

    expect(activeCircleWhere(reader)).toStrictEqual({
      orgId: "org-1",
      OR: [READER_PUBLIC_CIRCLE, { id: "circle-private" }],
    });
    expect(activeCircleWhere(reader)).toStrictEqual(teamAccessibleBy(reader));
  });
});
