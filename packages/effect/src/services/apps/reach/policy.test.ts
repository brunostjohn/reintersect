import type { AppCircleReach, AppReachCircle, AppReachInstall } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { HashSet } from "effect";
import { appMayNotify, appReachesCircle } from "./policy";

const WORKSPACE: AppReachInstall = { id: "install-workspace", kind: "Workspace", memberId: null };
const DEV: AppReachInstall = { id: "install-dev", kind: "DevMember", memberId: "developer" };
const SYSTEM: AppReachInstall = {
  id: "install-system",
  kind: "Workspace",
  memberId: null,
  system: true,
};

const circle = (overrides: Partial<AppReachCircle> = {}): AppReachCircle => ({
  id: "circle",
  visibility: "public",
  external: false,
  ...overrides,
});

const reach = (overrides: Partial<AppCircleReach> = {}): AppCircleReach => ({
  developers: HashSet.empty(),
  invited: HashSet.empty(),
  ...overrides,
});

describe("appReachesCircle", () => {
  it("lets workspace installs reach public circles and invited private circles only", () => {
    const privateCircle = circle({ visibility: "private" });

    expect(appReachesCircle(circle(), reach())(WORKSPACE)).toBe(true);
    expect(appReachesCircle(privateCircle, reach())(WORKSPACE)).toBe(false);
    expect(
      appReachesCircle(privateCircle, reach({ invited: HashSet.make(WORKSPACE.id) }))(WORKSPACE),
    ).toBe(true);
  });

  it("limits dev installs to circles their developer belongs to, invited or not", () => {
    const developers = HashSet.make("developer");

    expect(appReachesCircle(circle(), reach())(DEV)).toBe(false);
    expect(appReachesCircle(circle(), reach({ invited: HashSet.make(DEV.id) }))(DEV)).toBe(false);
    expect(appReachesCircle(circle({ visibility: "private" }), reach({ developers }))(DEV)).toBe(
      true,
    );
  });

  it("never reaches Connect circles", () => {
    const connect = circle({ external: true });
    const everything = reach({
      developers: HashSet.make("developer"),
      invited: HashSet.make(WORKSPACE.id),
    });

    expect(appReachesCircle(connect, everything)(WORKSPACE)).toBe(false);
    expect(appReachesCircle(connect, everything)(DEV)).toBe(false);
  });

  it("lets the system install reach every circle without an invitation", () => {
    expect(appReachesCircle(circle(), reach())(SYSTEM)).toBe(true);
    expect(appReachesCircle(circle({ visibility: "private" }), reach())(SYSTEM)).toBe(true);
    expect(appReachesCircle(circle({ external: true }), reach())(SYSTEM)).toBe(true);
  });
});

describe("appMayNotify", () => {
  it("lets dev installs notify only their developer", () => {
    expect(appMayNotify(DEV)("developer")).toBe(true);
    expect(appMayNotify(DEV)("someone-else")).toBe(false);
    expect(appMayNotify(WORKSPACE)("someone-else")).toBe(true);
  });
});
