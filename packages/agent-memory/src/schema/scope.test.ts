import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { type MemoryScope, pairMemoryScope, parseScopeKey, scopeKey } from "./scope";

const ORGANIZATION_ID = "org_2h9k";

const scopes: ReadonlyArray<{ readonly scope: MemoryScope; readonly key: string }> = [
  {
    scope: { kind: "member", organizationId: ORGANIZATION_ID, memberId: "mem_41" },
    key: "member:mem_41",
  },
  {
    scope: { kind: "circle", organizationId: ORGANIZATION_ID, teamId: "team_7" },
    key: "circle:team_7",
  },
  {
    scope: { kind: "workspace", organizationId: ORGANIZATION_ID },
    key: `workspace:${ORGANIZATION_ID}`,
  },
  {
    scope: {
      kind: "repository",
      organizationId: ORGANIZATION_ID,
      repositoryId: "904812",
      repositoryFullName: null,
    },
    key: "repository:904812",
  },
  {
    scope: {
      kind: "pair",
      organizationId: ORGANIZATION_ID,
      memberAId: "mem_12",
      memberBId: "mem_41",
    },
    key: "pair:mem_12:mem_41",
  },
];

describe("scopeKey", () => {
  it.each(scopes)("keys the $scope.kind scope by its owning id", ({ scope, key }) => {
    expect(scopeKey(scope)).toBe(key);
  });

  it("keys the workspace scope by the organization id", () => {
    expect(scopeKey({ kind: "workspace", organizationId: ORGANIZATION_ID })).toBe(
      `workspace:${ORGANIZATION_ID}`,
    );
  });
});

describe("parseScopeKey", () => {
  it.each(scopes)("round-trips the $scope.kind scope", ({ scope, key }) => {
    expect(parseScopeKey({ organizationId: ORGANIZATION_ID, scopeKey: key })).toStrictEqual(
      Option.some(scope),
    );
  });

  it.each([
    "",
    "member",
    "member:",
    ":mem_41",
    "invite:mem_41",
    "workspace:other_org",
    "pair:mem_41",
    "pair:mem_41:mem_12",
    "pair:mem_12:mem_12",
    "pair:mem_12:mem_41:mem_77",
    "pair::mem_41",
  ])("rejects the malformed key %j", (key) => {
    expect(parseScopeKey({ organizationId: ORGANIZATION_ID, scopeKey: key })).toStrictEqual(
      Option.none(),
    );
  });

  it("keeps the repository label unresolved", () => {
    const parsed = parseScopeKey({
      organizationId: ORGANIZATION_ID,
      scopeKey: "repository:904812",
    });

    expect(Option.getOrThrow(parsed)).toMatchObject({ repositoryFullName: null });
  });
});

describe("pairMemoryScope", () => {
  it("sorts the two members so either side names the same scope", () => {
    const forward = pairMemoryScope({
      organizationId: ORGANIZATION_ID,
      memberIds: ["mem_41", "mem_12"],
    });
    const backward = pairMemoryScope({
      organizationId: ORGANIZATION_ID,
      memberIds: ["mem_12", "mem_41"],
    });

    expect(forward).toStrictEqual(backward);
    expect(scopeKey(forward)).toBe("pair:mem_12:mem_41");
  });
});
