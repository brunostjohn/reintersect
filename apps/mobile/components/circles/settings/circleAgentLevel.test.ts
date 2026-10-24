/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import type { CircleAgentLevelInput, CircleAgentLevelStateOptions } from "./circleAgentLevel";
import { circleAgentLevelState, circleAgentLevelView } from "./circleAgentLevel";

const circle = {
  id: "team_1",
  agentLevel: null,
  visibility: "public" as const,
  external: false,
  connectPeer: undefined,
};

const ready: CircleAgentLevelStateOptions = {
  flag: { enabled: true, resolved: true },
  circle,
  canManage: true,
  roleSettled: true,
  pool: { row: { claudeUsable: true, codexUsable: false }, details: "complete" },
};

const level = (overrides: Partial<CircleAgentLevelInput> = {}): CircleAgentLevelInput => ({
  stored: null,
  visibility: "public",
  external: false,
  connected: false,
  ...overrides,
});

describe("circleAgentLevelState", () => {
  it("waits for the flag, the circle, the role and the pool status", () => {
    expect(circleAgentLevelState({ ...ready, flag: { enabled: false, resolved: false } })).toEqual({
      kind: "pending",
    });
    expect(circleAgentLevelState({ ...ready, circle: undefined })).toEqual({ kind: "pending" });
    expect(circleAgentLevelState({ ...ready, roleSettled: false })).toEqual({ kind: "pending" });
    expect(
      circleAgentLevelState({ ...ready, pool: { row: undefined, details: "unknown" } }),
    ).toEqual({ kind: "pending" });
  });

  it("hides the section when the circle agent is off", () => {
    expect(circleAgentLevelState({ ...ready, flag: { enabled: false, resolved: true } })).toEqual({
      kind: "hidden",
    });
  });

  it("reads the stored level, visibility and connection off the circle", () => {
    expect(
      circleAgentLevelState({
        ...ready,
        circle: { ...circle, agentLevel: "high", connectPeer: { id: "peer_1" } },
        canManage: false,
      }),
    ).toEqual({
      kind: "ready",
      teamId: "team_1",
      level: { stored: "high", visibility: "public", external: false, connected: true },
      canEdit: false,
      needsSubscription: false,
    });
  });

  it("needs a subscription when the workspace has no status row or no usable account", () => {
    const needs = (pool: CircleAgentLevelStateOptions["pool"]) => {
      const state = circleAgentLevelState({ ...ready, pool });

      return state.kind === "ready" ? state.needsSubscription : null;
    };

    expect(needs({ row: undefined, details: "complete" })).toBe(true);
    expect(needs({ row: { claudeUsable: false, codexUsable: false }, details: "complete" })).toBe(
      true,
    );
    expect(needs({ row: undefined, details: "error" })).toBe(false);
  });
});

describe("circleAgentLevelView", () => {
  it("defaults public circles to Medium and private ones to Low", () => {
    expect(
      circleAgentLevelView({ level: level(), canEdit: true, needsSubscription: false }).current,
    ).toBe("medium");
    expect(
      circleAgentLevelView({
        level: level({ visibility: "private" }),
        canEdit: true,
        needsSubscription: false,
      }).current,
    ).toBe("low");
  });

  it("locks external and connected circles on Mentions", () => {
    expect(
      circleAgentLevelView({
        level: level({ stored: "high", connected: true }),
        canEdit: true,
        needsSubscription: true,
      }),
    ).toEqual({ current: "mentions", editable: false, note: "externalOnly", showsGap: false });
  });

  it("is read only for members who don't admin the circle", () => {
    expect(
      circleAgentLevelView({ level: level(), canEdit: false, needsSubscription: false }),
    ).toEqual({ current: "medium", editable: false, note: "adminsOnly", showsGap: false });
  });

  it("asks for a subscription only above Mentions", () => {
    expect(
      circleAgentLevelView({ level: level(), canEdit: true, needsSubscription: true }).showsGap,
    ).toBe(true);
    expect(
      circleAgentLevelView({
        level: level({ stored: "mentions" }),
        canEdit: true,
        needsSubscription: true,
      }).showsGap,
    ).toBe(false);
  });
});
