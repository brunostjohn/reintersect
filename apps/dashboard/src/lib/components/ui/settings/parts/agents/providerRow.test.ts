import { describe, expect, it } from "vitest";
import {
  type ConnectedProviderRecord,
  needsReconnect,
  toProviderRow,
} from "$lib/components/ui/settings/parts/agents/providerRow";

const CONNECTED_AT = Date.UTC(2026, 6, 20, 12, 0, 0);

const record = (overrides: Partial<ConnectedProviderRecord> = {}): ConnectedProviderRecord => ({
  provider: "AnthropicClaudeCode",
  accountEmail: "bruno@reintersect.com",
  refreshFailedAt: null,
  createdAt: CONNECTED_AT,
  ...overrides,
});

describe("needsReconnect", () => {
  it("is false for a healthy connection", () => {
    expect(needsReconnect(record())).toBe(false);
  });

  it("is true once a refresh has been rejected", () => {
    expect(needsReconnect(record({ refreshFailedAt: Date.now() }))).toBe(true);
  });

  it("ignores token expiry entirely", () => {
    const longExpired = record({ refreshFailedAt: null }) as ConnectedProviderRecord & {
      tokenExpiresAt: number;
    };
    longExpired.tokenExpiresAt = Date.now() - 90 * 24 * 60 * 60 * 1000;

    expect(needsReconnect(longExpired)).toBe(false);
  });

  it("treats an absent field as healthy rather than broken", () => {
    expect(needsReconnect(record({ refreshFailedAt: undefined }))).toBe(false);
  });
});

describe("toProviderRow", () => {
  it("carries the account email through", () => {
    expect(toProviderRow(record()).accountEmail).toBe("bruno@reintersect.com");
  });

  it("treats a blank or absent email as no email, so the row omits it", () => {
    expect(toProviderRow(record({ accountEmail: "   " })).accountEmail).toBeNull();
    expect(toProviderRow(record({ accountEmail: null })).accountEmail).toBeNull();
    expect(toProviderRow(record({ accountEmail: undefined })).accountEmail).toBeNull();
  });

  it("accepts createdAt as epoch millis or a Date, since Zero sends numbers", () => {
    expect(toProviderRow(record()).connectedAt).toStrictEqual(new Date(CONNECTED_AT));
    expect(toProviderRow(record({ createdAt: new Date(CONNECTED_AT) })).connectedAt).toStrictEqual(
      new Date(CONNECTED_AT),
    );
  });

  it("reports an unknown connection date as null rather than the epoch", () => {
    expect(toProviderRow(record({ createdAt: null })).connectedAt).toBeNull();
  });
});
