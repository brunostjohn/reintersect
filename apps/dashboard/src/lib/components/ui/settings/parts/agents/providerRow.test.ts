import { describe, expect, it } from "vitest";
import {
  type ConnectedProviderRecord,
  groupByProvider,
  needsReconnect,
  toProviderRow,
} from "$lib/components/ui/settings/parts/agents/providerRow";

const CONNECTED_AT = Date.UTC(2026, 6, 20, 12, 0, 0);

const HOUR = 60 * 60 * 1000;

const DAY = 24 * HOUR;

const record = (overrides: Partial<ConnectedProviderRecord> = {}): ConnectedProviderRecord => ({
  id: "auth_claude_1",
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
  it("carries the row id through, so several accounts of one provider stay distinct", () => {
    expect(toProviderRow(record()).id).toBe("auth_claude_1");
  });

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

  it("turns the usage timestamps Zero sends as numbers into dates", () => {
    const row = toProviderRow(
      record({
        planType: "max_20x",
        sessionUsedPercent: 51,
        sessionResetsAt: CONNECTED_AT + HOUR,
        weeklyUsedPercent: 14,
        weeklyResetsAt: CONNECTED_AT + DAY,
        usingExtraUsage: true,
        usageObservedAt: CONNECTED_AT,
        limitedUntil: CONNECTED_AT + HOUR,
      }),
    );

    expect(row).toMatchObject({
      planType: "max_20x",
      sessionUsedPercent: 51,
      sessionResetsAt: new Date(CONNECTED_AT + HOUR),
      weeklyUsedPercent: 14,
      weeklyResetsAt: new Date(CONNECTED_AT + DAY),
      usingExtraUsage: true,
      usageObservedAt: new Date(CONNECTED_AT),
      limitedUntil: new Date(CONNECTED_AT + HOUR),
    });
  });

  it("treats absent usage columns as no usage rather than zero", () => {
    expect(toProviderRow(record())).toMatchObject({
      planType: null,
      sessionUsedPercent: null,
      sessionResetsAt: null,
      weeklyUsedPercent: null,
      weeklyResetsAt: null,
      usingExtraUsage: false,
      usageObservedAt: null,
      limitedUntil: null,
    });
  });

  it("carries the account kind, organization and plan name through", () => {
    const row = toProviderRow(
      record({ accountKind: "Organization", organizationName: "Acme Inc", planName: "Team" }),
    );

    expect(row).toMatchObject({
      accountKind: "Organization",
      organizationName: "Acme Inc",
      planName: "Team",
    });
  });

  it("treats an absent account kind, organization or plan name as unknown", () => {
    expect(toProviderRow(record())).toMatchObject({
      accountKind: null,
      organizationName: null,
      planName: null,
    });
  });

  it("turns model-scoped limits into dates, ordered Fable, Opus, Sonnet, then the rest", () => {
    const row = toProviderRow(
      record({
        scopedLimits: [
          { family: "haiku", label: "Haiku", usedPercent: 5 },
          { family: "sonnet", label: "Sonnet", usedPercent: 10, resetsAt: CONNECTED_AT + DAY },
          {
            family: "fable",
            label: "Fable",
            usedPercent: 100,
            resetsAt: CONNECTED_AT + DAY,
            limitedUntil: CONNECTED_AT + DAY,
          },
          { family: "opus", label: "Opus", usedPercent: null },
        ],
      }),
    );

    expect(row.scopedLimits.map((limit) => limit.family)).toStrictEqual([
      "fable",
      "opus",
      "sonnet",
      "haiku",
    ]);
    expect(row.scopedLimits[0]).toStrictEqual({
      family: "fable",
      label: "Fable",
      usedPercent: 100,
      resetsAt: new Date(CONNECTED_AT + DAY),
      limitedUntil: new Date(CONNECTED_AT + DAY),
    });
    expect(row.scopedLimits[1]).toMatchObject({
      usedPercent: null,
      resetsAt: null,
      limitedUntil: null,
    });
  });

  it("has no model-scoped limits when the account reports none", () => {
    expect(toProviderRow(record()).scopedLimits).toStrictEqual([]);
  });

  it("treats a blank organization or plan name as no name", () => {
    const row = toProviderRow(record({ organizationName: "  ", planName: "" }));

    expect(row).toMatchObject({ organizationName: null, planName: null });
  });

  it("turns the warm-up timestamps Zero sends as numbers into dates", () => {
    const row = toProviderRow(
      record({
        warmupDayLocal: "2026-07-21",
        warmupOutcome: "Started",
        warmupAt: CONNECTED_AT + DAY,
        warmupResetsAt: CONNECTED_AT + DAY + 5 * HOUR,
      }),
    );

    expect(row).toMatchObject({
      warmupDayLocal: "2026-07-21",
      warmupOutcome: "Started",
      warmupAt: new Date(CONNECTED_AT + DAY),
      warmupResetsAt: new Date(CONNECTED_AT + DAY + 5 * HOUR),
    });
  });

  it("treats an account that was never warmed up as having no warm-up", () => {
    expect(toProviderRow(record())).toMatchObject({
      warmupDayLocal: null,
      warmupOutcome: null,
      warmupAt: null,
      warmupResetsAt: null,
    });
  });

  it("keeps a warm-up without a confirmed reset time", () => {
    const row = toProviderRow(
      record({ warmupOutcome: "Unverified", warmupAt: CONNECTED_AT, warmupResetsAt: undefined }),
    );

    expect(row).toMatchObject({
      warmupOutcome: "Unverified",
      warmupAt: new Date(CONNECTED_AT),
      warmupResetsAt: null,
    });
  });
});

describe("groupByProvider", () => {
  const rowOf = (overrides: Partial<ConnectedProviderRecord>) => toProviderRow(record(overrides));

  it("lists Claude Code before OpenAI Codex whatever order the rows arrive in", () => {
    const groups = groupByProvider([
      rowOf({ id: "codex_1", provider: "OpenAICodex" }),
      rowOf({ id: "claude_1" }),
    ]);

    expect(groups.map((group) => group.provider)).toStrictEqual([
      "AnthropicClaudeCode",
      "OpenAICodex",
    ]);
  });

  it("orders accounts oldest first, then by id when they were connected together", () => {
    const groups = groupByProvider([
      rowOf({ id: "claude_c", createdAt: CONNECTED_AT + DAY }),
      rowOf({ id: "claude_b", createdAt: CONNECTED_AT }),
      rowOf({ id: "claude_a", createdAt: CONNECTED_AT }),
    ]);

    expect(groups[0]?.accounts.map((row) => row.id)).toStrictEqual([
      "claude_a",
      "claude_b",
      "claude_c",
    ]);
  });

  it("puts an account with no connection date last", () => {
    const groups = groupByProvider([
      rowOf({ id: "claude_undated", createdAt: null }),
      rowOf({ id: "claude_dated" }),
    ]);

    expect(groups[0]?.accounts.map((row) => row.id)).toStrictEqual([
      "claude_dated",
      "claude_undated",
    ]);
  });

  it("leaves out a provider with no accounts", () => {
    const groups = groupByProvider([rowOf({ id: "codex_1", provider: "OpenAICodex" })]);

    expect(groups.map((group) => group.provider)).toStrictEqual(["OpenAICodex"]);
  });

  it("returns no groups when nothing is connected", () => {
    expect(groupByProvider([])).toStrictEqual([]);
  });
});
