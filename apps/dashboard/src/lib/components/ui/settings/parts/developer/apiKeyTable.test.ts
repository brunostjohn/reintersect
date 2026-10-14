import type { ApiKeyTableSource } from "$lib/components/ui/settings/parts/developer/types";
import { createId } from "@paralleldrive/cuid2";
import { Schema } from "effect";
import { describe, expect, expectTypeOf, it } from "vitest";
import {
  ApiKeyFormSchema,
  apiKeyExpiryToSeconds,
  createApiKeyFormDefaults,
} from "$lib/components/ui/settings/parts/developer/apiKeyFormSchema";
import {
  API_KEY_MASK,
  countApiKeyRows,
  deriveApiKeyTableRow,
  deriveApiKeyTableRows,
  filterApiKeyRows,
  formatApiKeyDate,
  getApiKeyStatus,
  getNextApiKeyExpiryAt,
  maskApiKey,
  scopeApiKeysToMember,
} from "$lib/components/ui/settings/parts/developer/apiKeyTable";

const NOW = Date.parse("2025-01-22T00:00:00.000Z");
const MEMBER_ID = createId();
const OTHER_MEMBER_ID = createId();

describe("API key table derivation", () => {
  it("keeps raw synchronized fields out of the display contract", () => {
    expectTypeOf<ApiKeyTableSource>().not.toHaveProperty("key");
    expectTypeOf<ApiKeyTableSource>().not.toHaveProperty("metadata");
    expectTypeOf<ApiKeyTableSource>().not.toHaveProperty("permissions");
  });

  it("masks only the public start and never exposes the stored key hash", () => {
    const row = deriveApiKeyTableRow(
      {
        access: "read",
        id: "key-1",
        prefix: "prefix_",
        start: "start_",
      },
      NOW,
    );

    expect(row.maskedKey).toBe(`start_${API_KEY_MASK}`);
  });

  it("falls back from start to prefix and then to masking characters", () => {
    expect(maskApiKey({ prefix: "ri_", start: null })).toBe(`ri_${API_KEY_MASK}`);
    expect(maskApiKey({ prefix: null, start: null })).toBe(API_KEY_MASK);
  });

  it("formats last-used dates and handles absent or malformed values as Never", () => {
    expect(formatApiKeyDate("2025-01-21T17:30:00.000Z")).toBe("21 Jan 2025");
    expect(formatApiKeyDate(Date.parse("2025-01-21T17:30:00.000Z"))).toBe("21 Jan 2025");
    expect(formatApiKeyDate(null)).toBe("Never");
    expect(formatApiKeyDate("not-a-date")).toBe("Never");
  });

  it("gives revoked status precedence over expired status", () => {
    const expired = { expiresAt: "2025-01-21T00:00:00.000Z" };

    expect(getApiKeyStatus({ ...expired, enabled: false }, NOW)).toBe("Revoked");
    expect(getApiKeyStatus({ ...expired, enabled: true }, NOW)).toBe("Expired");
    expect(getApiKeyStatus({ enabled: true, expiresAt: NOW }, NOW)).toBe("Expired");
    expect(getApiKeyStatus({ enabled: true, expiresAt: "2025-01-23T00:00:00.000Z" }, NOW)).toBe(
      "Active",
    );
    expect(getApiKeyStatus({ enabled: null, expiresAt: null }, NOW)).toBe("Active");
  });

  it("preserves strictly decoded access", () => {
    const rows = deriveApiKeyTableRows(
      [
        { access: "readWrite", id: "read-write" },
        { access: "read", id: "read" },
      ],
      NOW,
    );

    expect(rows.map(({ access }) => access)).toEqual(["readWrite", "read"]);
  });

  it("finds the next enabled expiry for a live status refresh", () => {
    expect(
      getNextApiKeyExpiryAt(
        [
          { enabled: true, expiresAt: NOW + 10_000, id: "later" },
          { enabled: false, expiresAt: NOW + 100, id: "revoked" },
          { enabled: true, expiresAt: NOW - 100, id: "already-expired" },
          { enabled: true, expiresAt: NOW + 1000, id: "next" },
        ],
        NOW,
      ),
    ).toBe(NOW + 1000);
    expect(getNextApiKeyExpiryAt([{ expiresAt: null, id: "never" }], NOW)).toBeNull();
  });

  it("decodes member scope and excludes soft-deleted, invalid or differently scoped keys", () => {
    const scoped = scopeApiKeysToMember(
      [
        {
          id: "current-workspace",
          key: "stored-hash-must-not-reach-the-table",
          metadata: JSON.stringify({ access: "readWrite", memberId: MEMBER_ID }),
        },
        {
          id: "other-workspace",
          metadata: JSON.stringify({ access: "read", memberId: OTHER_MEMBER_ID }),
        },
        {
          id: "soft-deleted",
          deletedAt: NOW - 1,
          metadata: JSON.stringify({ access: "read", memberId: MEMBER_ID }),
        },
        { id: "unscoped", metadata: null },
        { id: "invalid", metadata: "{not-json}" },
        { id: "missing" },
      ],
      MEMBER_ID,
    );

    expect(scoped.map(({ id }) => id)).toEqual(["current-workspace"]);
    expect(scoped[0]).toMatchObject({ access: "readWrite" });
    expect(scoped[0]).not.toHaveProperty("key");
  });

  it("normalizes nullable display fields without mutating the source", () => {
    const source = {
      access: "read",
      id: "key-1",
      lastRequest: null,
      name: "  Reports  ",
      start: "ri_",
    } as const;

    expect(deriveApiKeyTableRow(source, NOW)).toMatchObject({
      lastUsed: "Never used",
      lastUsedAt: null,
      name: "Reports",
    });
    expect(source.name).toBe("  Reports  ");
  });

  it("describes last use and an upcoming expiry only while the key is live", () => {
    const live = deriveApiKeyTableRow(
      {
        access: "read",
        id: "live",
        lastRequest: "2025-01-21T17:30:00.000Z",
        expiresAt: "2025-02-01T00:00:00.000Z",
      },
      NOW,
    );
    const expired = deriveApiKeyTableRow(
      { access: "read", id: "expired", expiresAt: "2025-01-01T00:00:00.000Z" },
      NOW,
    );
    const revoked = deriveApiKeyTableRow(
      { access: "read", id: "revoked", enabled: false, expiresAt: "2025-02-01T00:00:00.000Z" },
      NOW,
    );

    expect(live).toMatchObject({
      lastUsed: "Last used 21 Jan 2025",
      expires: "Expires 01 Feb 2025",
      status: "Active",
    });
    expect(expired.expires).toBeUndefined();
    expect(revoked.expires).toBeUndefined();
  });
});

describe("API key list filters", () => {
  const rows = deriveApiKeyTableRows(
    [
      { access: "read", id: "reports", name: "Reports" },
      { access: "readWrite", id: "deploy", name: "Deployments" },
      { access: "read", id: "old", name: "Old reports", enabled: false },
      { access: "readWrite", id: "temp", name: "Temporary", expiresAt: NOW - 1 },
    ],
    NOW,
  );
  const ids = (filters: Parameters<typeof filterApiKeyRows>[1]) =>
    filterApiKeyRows(rows, filters).map(({ id }) => id);

  it("filters by status, access and a case-insensitive name search", () => {
    expect(ids({ status: "active", access: null, term: "" })).toEqual(["reports", "deploy"]);
    expect(ids({ status: "revoked", access: null, term: "" })).toEqual(["old"]);
    expect(ids({ status: "expired", access: null, term: "" })).toEqual(["temp"]);
    expect(ids({ status: "all", access: "read", term: "" })).toEqual(["reports", "old"]);
    expect(ids({ status: "all", access: null, term: "  REPORTS " })).toEqual(["reports", "old"]);
    expect(ids({ status: "active", access: "readWrite", term: "report" })).toEqual([]);
  });

  it("counts every status and access level", () => {
    expect(countApiKeyRows(rows)).toEqual({
      all: 4,
      active: 2,
      expired: 1,
      revoked: 1,
      read: 2,
      readWrite: 2,
    });
  });
});

describe("API key creation form schema", () => {
  const decode = Schema.decodeUnknownSync(ApiKeyFormSchema);

  it("uses safe defaults", () => {
    expect(createApiKeyFormDefaults()).toEqual({
      expiry: "90",
      metadata: { access: "read" },
      name: "",
    });
  });

  it("converts every supported expiry into Better Auth seconds", () => {
    expect(apiKeyExpiryToSeconds("Never")).toBeNull();
    expect(apiKeyExpiryToSeconds("30")).toBe(30 * 24 * 60 * 60);
    expect(apiKeyExpiryToSeconds("90")).toBe(90 * 24 * 60 * 60);
    expect(apiKeyExpiryToSeconds("365")).toBe(365 * 24 * 60 * 60);
  });

  it("trims names and accepts the supported form values", () => {
    expect(
      decode({
        expiry: "365",
        metadata: { access: "readWrite" },
        name: "  Deployments  ",
      }),
    ).toEqual({
      expiry: "365",
      metadata: { access: "readWrite" },
      name: "Deployments",
    });
  });

  it("rejects blank and overlong trimmed names", () => {
    expect(() =>
      decode({
        expiry: "Never",
        metadata: { access: "read" },
        name: "   ",
      }),
    ).toThrow();
    expect(() =>
      decode({
        expiry: "Never",
        metadata: { access: "read" },
        name: "x".repeat(33),
      }),
    ).toThrow();
  });

  it("rejects unsupported expiry and access values", () => {
    expect(() =>
      decode({
        expiry: "7",
        metadata: { access: "read" },
        name: "Deployments",
      }),
    ).toThrow();
    expect(() =>
      decode({
        expiry: "Never",
        metadata: { access: "Admin" },
        name: "Deployments",
      }),
    ).toThrow();
  });

  it("does not accept client-supplied member scope", () => {
    expect(
      decode({
        expiry: "Never",
        metadata: { access: "read", memberId: MEMBER_ID },
        name: "Deployments",
      }),
    ).toEqual({
      expiry: "Never",
      metadata: { access: "read" },
      name: "Deployments",
    });
  });
});
