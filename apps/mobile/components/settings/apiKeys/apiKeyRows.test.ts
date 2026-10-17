/// <reference types="jest" />

import type { ApiKeySource } from "./types";
import { m } from "@reintersect/copy/messages";
import { Duration } from "effect";
import { calendarDate } from "@/lib/calendarTime";
import {
  API_KEY_MASK,
  apiKeyFilterItems,
  apiKeyFilterLabel,
  countApiKeyRows,
  DEFAULT_API_KEY_FILTERS,
  deriveApiKeyRow,
  filterApiKeyRows,
  isNarrowed,
  nextApiKeyExpiryAt,
  scopeApiKeysToMember,
} from "./apiKeyRows";

jest.mock("@reintersect/effect/schema", () =>
  jest.requireActual("../../../../../packages/effect/src/schema/apiKey"),
);

const NOW = 1_800_000_000_000;
const DAY_MS = Duration.toMillis(Duration.days(1));
const ME = "memberone";

const metadata = (memberId: string, access = "read") => JSON.stringify({ access, memberId });

const source = (overrides: Partial<ApiKeySource> = {}): ApiKeySource => ({
  access: "read",
  enabled: true,
  expiresAt: null,
  id: "key-1",
  lastRequest: null,
  name: "Deploy bot",
  prefix: "rei_",
  start: "rei_abc",
  ...overrides,
});

describe("scopeApiKeysToMember", () => {
  it("keeps your live keys and drops other members', deleted and malformed keys", () => {
    const scoped = scopeApiKeysToMember(
      [
        { id: "mine", metadata: metadata(ME, "readWrite"), name: "Mine" },
        { id: "theirs", metadata: metadata("membertwo") },
        { id: "deleted", metadata: metadata(ME), deletedAt: NOW },
        { id: "broken", metadata: "{" },
        { id: "missing", metadata: null },
      ],
      ME,
    );

    expect(scoped.map(({ id }) => id)).toEqual(["mine"]);
    expect(scoped[0]?.access).toBe("readWrite");
  });
});

describe("deriveApiKeyRow", () => {
  it("derives revoked, expired and active keys", () => {
    expect(deriveApiKeyRow(source({ enabled: false }), NOW).status).toBe("revoked");
    expect(deriveApiKeyRow(source({ expiresAt: NOW }), NOW).status).toBe("expired");
    expect(deriveApiKeyRow(source({ expiresAt: NOW + DAY_MS }), NOW).status).toBe("active");
  });

  it("only shows an expiry for active keys that expire", () => {
    const expiresAt = NOW + DAY_MS;

    expect(deriveApiKeyRow(source({ expiresAt }), NOW).expires).toBe(
      m.settings_user_api_keys_expires_on({ date: calendarDate(expiresAt) }),
    );
    expect(deriveApiKeyRow(source(), NOW).expires).toBeUndefined();
    expect(deriveApiKeyRow(source({ expiresAt: NOW - 1 }), NOW).expires).toBeUndefined();
  });

  it("labels last use, masks the key and falls back to an unnamed key", () => {
    expect(deriveApiKeyRow(source(), NOW).lastUsed).toBe(m.settings_user_api_keys_never_used());
    expect(deriveApiKeyRow(source({ lastRequest: NOW - DAY_MS }), NOW).lastUsed).toBe(
      m.settings_user_api_keys_last_used_on({ date: calendarDate(NOW - DAY_MS) }),
    );
    expect(deriveApiKeyRow(source(), NOW).maskedKey).toBe(`rei_abc${API_KEY_MASK}`);
    expect(deriveApiKeyRow(source({ start: null }), NOW).maskedKey).toBe(`rei_${API_KEY_MASK}`);
    expect(deriveApiKeyRow(source({ name: "  " }), NOW).name).toBe(
      m.settings_user_api_keys_unnamed_key(),
    );
  });
});

describe("filters and counts", () => {
  const rows = [
    deriveApiKeyRow(source({ id: "a", name: "Deploy bot" }), NOW),
    deriveApiKeyRow(source({ id: "b", name: "CI", access: "readWrite", enabled: false }), NOW),
    deriveApiKeyRow(source({ id: "c", name: "Old deploy", expiresAt: NOW - 1 }), NOW),
  ];

  it("defaults to active keys and narrows by status, access and name", () => {
    expect(filterApiKeyRows(rows, DEFAULT_API_KEY_FILTERS).map(({ id }) => id)).toEqual(["a"]);
    expect(
      filterApiKeyRows(rows, { status: "all", access: null, term: "deploy" }).map(({ id }) => id),
    ).toEqual(["a", "c"]);
    expect(
      filterApiKeyRows(rows, { status: "all", access: "readWrite", term: "" }).map(({ id }) => id),
    ).toEqual(["b"]);
    expect(filterApiKeyRows(rows, { status: "expired", access: null, term: "" })).toHaveLength(1);
  });

  it("counts every status and access level", () => {
    expect(countApiKeyRows(rows)).toEqual({
      all: 3,
      active: 1,
      expired: 1,
      revoked: 1,
      read: 2,
      readWrite: 1,
    });
  });

  it("marks the filter as narrowed away from the active default", () => {
    expect(isNarrowed(DEFAULT_API_KEY_FILTERS)).toBe(false);
    expect(isNarrowed({ ...DEFAULT_API_KEY_FILTERS, status: "all" })).toBe(true);
    expect(isNarrowed({ ...DEFAULT_API_KEY_FILTERS, access: "read" })).toBe(true);
  });

  it("labels the trigger with the status, plus the access when one is picked", () => {
    expect(apiKeyFilterLabel(DEFAULT_API_KEY_FILTERS)).toBe(
      m.settings_user_api_keys_filter_active(),
    );
    expect(apiKeyFilterLabel({ status: "revoked", access: "readWrite", term: "" })).toBe(
      m.settings_user_api_keys_filter_trigger({
        status: m.common_status_revoked(),
        access: m.common_labels_read_and_write(),
      }),
    );
  });

  it("builds Status and Access groups with counts and checks", () => {
    const onChange = jest.fn();
    const [status, access] = apiKeyFilterItems({
      filters: DEFAULT_API_KEY_FILTERS,
      counts: countApiKeyRows(rows),
      onChange,
    });

    expect(status?.label).toBe(m.settings_user_api_keys_filter_status());
    expect(status?.submenu.map(({ label }) => label)).toEqual([
      m.settings_user_api_keys_filter_active(),
      m.common_status_expired(),
      m.common_status_revoked(),
      m.common_labels_all(),
    ]);
    expect(status?.submenu.map(({ checked }) => checked)).toEqual([true, false, false, false]);
    expect(access?.label).toBe(m.common_labels_access());
    expect(access?.submenu.map(({ subtitle }) => subtitle)).toEqual(["3", "2", "1"]);

    access?.submenu[2]?.onPress();

    expect(onChange).toHaveBeenCalledWith({ ...DEFAULT_API_KEY_FILTERS, access: "readWrite" });
  });
});

describe("nextApiKeyExpiryAt", () => {
  it("picks the soonest future expiry of a live key", () => {
    expect(
      nextApiKeyExpiryAt(
        [
          source({ expiresAt: NOW + 3 * DAY_MS }),
          source({ expiresAt: NOW + DAY_MS }),
          source({ expiresAt: NOW + DAY_MS / 2, enabled: false }),
          source({ expiresAt: NOW - DAY_MS }),
        ],
        NOW,
      ),
    ).toBe(NOW + DAY_MS);
    expect(nextApiKeyExpiryAt([source()], NOW)).toBeNull();
  });
});
