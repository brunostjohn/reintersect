import { describe, expect, it } from "vitest";
import { isAdminRole, matchesRoleFilter, memberRoleLabel } from "./roles";

describe("member roles", () => {
  it("treats owners and admins as admins", () => {
    expect(["owner", "admin", "member"].map(isAdminRole)).toEqual([true, true, false]);
  });

  it("labels unknown roles as members", () => {
    expect(memberRoleLabel("owner")).toBe("Owner");
    expect(memberRoleLabel("admin")).toBe("Admin");
    expect(memberRoleLabel("member")).toBe("Member");
    expect(memberRoleLabel("guest")).toBe("Member");
  });

  it("decides whether a changed role still belongs in the filtered list", () => {
    expect(matchesRoleFilter("member", undefined)).toBe(true);
    expect(matchesRoleFilter("owner", "admins")).toBe(true);
    expect(matchesRoleFilter("member", "admins")).toBe(false);
    expect(matchesRoleFilter("admin", "members")).toBe(false);
    expect(matchesRoleFilter("member", "members")).toBe(true);
  });
});
