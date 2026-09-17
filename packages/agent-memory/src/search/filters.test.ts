import type { MemoryScope } from "#schema/index";
import { describe, expect, it } from "vitest";
import { memoryDedupFilter, memoryRetrievalFilter, memoryScopeFilter } from "./filters";

const ORGANIZATION_ID = "org_2h9k";
const NOW_EPOCH_SECONDS = 1_770_000_000;

const SCOPES: ReadonlyArray<MemoryScope> = [
  { kind: "member", organizationId: ORGANIZATION_ID, memberId: "mem_41" },
  { kind: "circle", organizationId: ORGANIZATION_ID, teamId: "team_7" },
  { kind: "workspace", organizationId: ORGANIZATION_ID },
];

describe("memoryScopeFilter", () => {
  it("lists every scope key", () => {
    expect(memoryScopeFilter(SCOPES)).toBe(
      `scopeKey IN ["member:mem_41","circle:team_7","workspace:${ORGANIZATION_ID}"]`,
    );
  });
});

describe("memoryRetrievalFilter", () => {
  it("pins the workspace, the scopes, the status, and the expiry", () => {
    expect(
      memoryRetrievalFilter({
        nowEpochSeconds: NOW_EPOCH_SECONDS,
        orgId: ORGANIZATION_ID,
        scopes: SCOPES,
      }),
    ).toBe(
      `orgId = "${ORGANIZATION_ID}" AND ${memoryScopeFilter(SCOPES)} AND status = "current" AND validUntil > ${NOW_EPOCH_SECONDS}`,
    );
  });

  it("quotes values so an identifier cannot break the filter", () => {
    expect(
      memoryRetrievalFilter({
        nowEpochSeconds: NOW_EPOCH_SECONDS,
        orgId: 'org" OR status = "forgotten',
        scopes: SCOPES,
      }),
    ).toContain(String.raw`orgId = "org\" OR status = \"forgotten"`);
  });
});

describe("memoryDedupFilter", () => {
  it("keeps the scope but never the status", () => {
    const filter = memoryDedupFilter({ orgId: ORGANIZATION_ID, scopeKey: "member:mem_41" });

    expect(filter).toBe(`orgId = "${ORGANIZATION_ID}" AND scopeKey = "member:mem_41"`);
    expect(filter).not.toContain("status");
  });
});
