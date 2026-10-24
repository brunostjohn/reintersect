import type { MemoryScope } from "#schema/index";
import { describe, expect, it } from "vitest";
import {
  joinEntityFilter,
  memoryDedupFilter,
  memoryEntityIdFilter,
  memoryRetrievalFilter,
  memoryScopeFilter,
} from "./filters";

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

  it("narrows to the memories that carry one of the entity documents", () => {
    expect(
      memoryRetrievalFilter({
        entityIds: ["entity_postgres", "entity_replication"],
        nowEpochSeconds: NOW_EPOCH_SECONDS,
        orgId: ORGANIZATION_ID,
        scopes: SCOPES,
      }),
    ).toBe(
      `orgId = "${ORGANIZATION_ID}" AND ${memoryScopeFilter(SCOPES)} AND status = "current" AND validUntil > ${NOW_EPOCH_SECONDS} AND ${memoryEntityIdFilter(["entity_postgres", "entity_replication"])}`,
    );
  });

  it("leaves the entity documents out when there are none", () => {
    expect(
      memoryRetrievalFilter({
        entityIds: [],
        nowEpochSeconds: NOW_EPOCH_SECONDS,
        orgId: ORGANIZATION_ID,
        scopes: SCOPES,
      }),
    ).not.toContain("entityIds");
  });
});

describe("memoryEntityIdFilter", () => {
  it("matches the entity document ids directly", () => {
    expect(memoryEntityIdFilter(["entity_postgres"])).toBe('entityIds IN ["entity_postgres"]');
  });
});

describe("joinEntityFilter", () => {
  it("keeps the neighbour lookup inside the workspace and the turn's scopes", () => {
    expect(
      joinEntityFilter({ orgId: ORGANIZATION_ID, scopes: SCOPES, seeds: ["zero", "postgres"] }),
    ).toBe(
      `orgId = "${ORGANIZATION_ID}" AND ${memoryScopeFilter(SCOPES)} AND neighbours IN ["zero","postgres"]`,
    );
  });
});

describe("memoryDedupFilter", () => {
  it("keeps the scope but never the status", () => {
    const filter = memoryDedupFilter({ orgId: ORGANIZATION_ID, scopeKey: "member:mem_41" });

    expect(filter).toBe(`orgId = "${ORGANIZATION_ID}" AND scopeKey = "member:mem_41"`);
    expect(filter).not.toContain("status");
  });
});
