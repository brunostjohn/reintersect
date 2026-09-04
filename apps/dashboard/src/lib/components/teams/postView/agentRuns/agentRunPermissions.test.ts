import type { RunPhase } from "./types";
import { describe, expect, it } from "vitest";
import { canWriteRun, isTerminalRunPhase } from "./agentRunPermissions";

const VIEWER = "member-me";
const OWNER = "member-owner";

const write = (overrides: Partial<Parameters<typeof canWriteRun>[0]> = {}) =>
  canWriteRun({
    ownerMemberId: OWNER,
    viewerMemberId: VIEWER,
    memberGrants: [],
    circleGrants: [],
    viewerTeamIds: new Set<string>(),
    ...overrides,
  });

describe("canWriteRun", () => {
  it("lets the owner write their own run", () => {
    expect(write({ ownerMemberId: VIEWER })).toBe(true);
  });

  it("keeps a read-only member grant out", () => {
    expect(write({ memberGrants: [{ memberId: VIEWER, permission: "read" }] })).toBe(false);
  });

  it("admits a readWrite member grant for the viewer", () => {
    expect(write({ memberGrants: [{ memberId: VIEWER, permission: "readWrite" }] })).toBe(true);
  });

  it("ignores a readWrite member grant issued to somebody else", () => {
    expect(write({ memberGrants: [{ memberId: "member-other", permission: "readWrite" }] })).toBe(
      false,
    );
  });

  it("admits a readWrite circle grant for a circle the viewer is in", () => {
    expect(
      write({
        circleGrants: [{ teamId: "team-1", permission: "readWrite" }],
        viewerTeamIds: new Set(["team-1"]),
      }),
    ).toBe(true);
  });

  it("keeps a readWrite circle grant out when the viewer is not in that circle", () => {
    expect(
      write({
        circleGrants: [{ teamId: "team-1", permission: "readWrite" }],
        viewerTeamIds: new Set(["team-2"]),
      }),
    ).toBe(false);
  });

  it("keeps a read-only circle grant out even inside the circle", () => {
    expect(
      write({
        circleGrants: [{ teamId: "team-1", permission: "read" }],
        viewerTeamIds: new Set(["team-1"]),
      }),
    ).toBe(false);
  });
});

describe("isTerminalRunPhase", () => {
  it("treats only failed and settled runs as finished", () => {
    const phases: readonly RunPhase[] = ["queued", "running", "awaiting", "failed", "settled"];

    expect(phases.map(isTerminalRunPhase)).toEqual([false, false, false, true, true]);
  });
});
