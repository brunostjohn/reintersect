import { describe, expect, it } from "@effect/vitest";
import { appObjectsAccessFilter } from "./accessFilter";

describe("appObjectsAccessFilter", () => {
  it("reads workspace installs and the member's own dev installs, by workspace or circle visibility", () => {
    expect(
      appObjectsAccessFilter({
        circleIds: ["team_1", "team_2"],
        devMemberId: "member_1",
        orgId: "org_1",
      }),
    ).toBe(
      'orgId = "org_1" AND (installKind = "workspace" OR devMemberId = "member_1") AND (visibility = "workspace" OR circleIds IN ["team_1","team_2"])',
    );
  });

  it("reads workspace installs only when no member's dev installs may be shown", () => {
    expect(appObjectsAccessFilter({ circleIds: ["team_1"], orgId: "org_1" })).toBe(
      'orgId = "org_1" AND installKind = "workspace" AND (visibility = "workspace" OR circleIds IN ["team_1"])',
    );
  });

  it("keeps circle-visible objects out when no circle is readable", () => {
    expect(appObjectsAccessFilter({ circleIds: [], devMemberId: "member_1", orgId: "org_1" })).toBe(
      'orgId = "org_1" AND (installKind = "workspace" OR devMemberId = "member_1") AND (visibility = "workspace" OR circleIds IN [])',
    );
  });

  it("quotes ids so a value cannot widen the filter", () => {
    expect(
      appObjectsAccessFilter({ circleIds: ['a" OR orgId != "x'], devMemberId: "m", orgId: "o" }),
    ).toContain('circleIds IN ["a\\" OR orgId != \\"x"]');
  });
});
