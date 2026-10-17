/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import type { CircleMembershipInput } from "./circleSignals";
import { m } from "@reintersect/copy/messages";
import { Array } from "effect";
import { buildCircleSignals } from "./circleSignals";
import { readStateOf, teamHeadOf } from "./circleStateFixtures";
import { circlesLeavePlan } from "./circlesLeave";

jest.mock("@reintersect/effect/schema", () =>
  jest.requireActual("../../../../packages/effect/src/schema/circleJoinPolicy"),
);
jest.mock("@reintersect/zero/helpers", () =>
  jest.requireActual("@/components/chat/model/jestMocks").zeroHelpersMock(),
);

const NOW = Date.UTC(2026, 9, 13, 12);

interface CircleOverrides {
  readonly name: string;
  readonly role?: "owner" | "admin" | "member";
  readonly visibility?: "public" | "private";
  readonly joinPolicy?: "open" | "default" | "everyone";
}

const membership = ({
  name,
  role = "member",
  visibility = "private",
  joinPolicy = "open",
}: CircleOverrides): CircleMembershipInput => ({
  id: `tm-${name}`,
  role,
  createdAt: NOW,
  joinedAt: NOW,
  notificationsMutedAt: null,
  notificationsMutedUntil: null,
  ...readStateOf({ id: `tm-${name}` }),
  team: {
    id: name,
    slug: name,
    name,
    emoji: "🧪",
    visibility,
    joinPolicy,
    external: false,
    ...teamHeadOf({ id: name }),
  },
});

const planFor = (circles: ReadonlyArray<CircleOverrides>) =>
  circlesLeavePlan(
    buildCircleSignals({
      memberships: Array.map(circles, membership),
      waiting: [],
      mentions: [],
      unreadCounts: {},
      chatEnabled: false,
      now: NOW,
    }),
  );

const leftNames = (plan: ReturnType<typeof planFor>) =>
  Array.map(plan.leavable, ({ team }) => team.name);

describe("circlesLeavePlan", () => {
  it("leaves plain public circles without notes", () => {
    const plan = planFor([{ name: "design", visibility: "public" }]);

    expect(leftNames(plan)).toEqual(["design"]);
    expect(plan.notes).toEqual([]);
  });

  it("warns that private circles need an invite to come back", () => {
    const plan = planFor([{ name: "launch" }]);

    expect(leftNames(plan)).toEqual(["launch"]);
    expect(plan.notes).toEqual([m.circles_all_leave_private_note()]);
  });

  it("keeps private circles the viewer owns", () => {
    const plan = planFor([
      { name: "launch", role: "owner" },
      { name: "ops", visibility: "public" },
    ]);

    expect(leftNames(plan)).toEqual(["ops"]);
    expect(plan.notes).toEqual([m.circles_all_leave_owner_note({ count: 1 })]);
  });

  it("titles the count of circles it will leave around the ones the viewer owns", () => {
    const plan = planFor([
      { name: "launch", role: "owner" },
      { name: "ops", visibility: "public" },
      { name: "design", visibility: "public" },
    ]);

    expect(plan.title).toBe(m.circles_all_leave_title({ count: 2 }));
    expect(plan.notes).toEqual([m.circles_all_leave_owner_note({ count: 1 })]);
  });

  it("notes every owned circle while leaving the rest", () => {
    const plan = planFor([
      { name: "launch", role: "owner" },
      { name: "infra", role: "owner" },
      { name: "ops", visibility: "public" },
    ]);

    expect(leftNames(plan)).toEqual(["ops"]);
    expect(plan.title).toBe(m.circles_all_leave_title({ count: 1 }));
    expect(plan.notes).toEqual([m.circles_all_leave_owner_note({ count: 2 })]);
  });

  it("says there is nothing to leave when the viewer owns the only selected circle", () => {
    const plan = planFor([{ name: "launch", role: "owner" }]);

    expect(plan.leavable).toEqual([]);
    expect(plan.title).toBe(m.mobile_circles_leave_none_title());
    expect(plan.notes).toEqual([m.circles_all_leave_owner_note({ count: 1 })]);
  });

  it("says there is nothing to leave when the viewer owns every selected circle", () => {
    const plan = planFor([
      { name: "launch", role: "owner" },
      { name: "infra", role: "owner" },
    ]);

    expect(plan.title).toBe(m.mobile_circles_leave_none_title());
    expect(plan.notes).toEqual([m.circles_all_leave_owner_note({ count: 2 })]);
  });

  it("never leaves the everyone circle", () => {
    const plan = planFor([{ name: "General", visibility: "public", joinPolicy: "everyone" }]);

    expect(plan.leavable).toEqual([]);
    expect(plan.notes).toEqual([m.circles_all_leave_everyone_note({ name: "General" })]);
  });
});
