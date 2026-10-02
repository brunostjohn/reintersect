import type {
  ProviderRow,
  ScopedLimit,
} from "$lib/components/ui/settings/parts/agents/providerRow";
import { describe, expect, it } from "vitest";
import { summarizeProvider } from "$lib/components/ui/settings/parts/agents/providerSummary";

const MINUTE = 60 * 1000;

const HOUR = 60 * MINUTE;

const DAY = 24 * HOUR;

const NOW = new Date(2026, 8, 30, 12, 0, 0);

const at = (offset: number) => new Date(NOW.getTime() + offset);

const row = (id: string, overrides: Partial<ProviderRow> = {}): ProviderRow => ({
  id,
  provider: "AnthropicClaudeCode",
  accountEmail: `${id}@reintersect.com`,
  connectedAt: at(-30 * DAY),
  needsReconnect: false,
  planType: null,
  sessionUsedPercent: null,
  sessionResetsAt: null,
  weeklyUsedPercent: null,
  weeklyResetsAt: null,
  usingExtraUsage: false,
  usageObservedAt: at(-5 * MINUTE),
  limitedUntil: null,
  accountKind: null,
  organizationName: null,
  planName: null,
  scopedLimits: [],
  warmupDayLocal: null,
  warmupOutcome: null,
  warmupAt: null,
  warmupResetsAt: null,
  ...overrides,
});

const scoped = (family: string, usedPercent: number): ScopedLimit => ({
  family,
  label: family.charAt(0).toUpperCase() + family.slice(1),
  usedPercent,
  resetsAt: at(3 * DAY),
  limitedUntil: null,
});

describe("summarizeProvider counts", () => {
  it("splits accounts into ready, limited and needing reconnection", () => {
    const summary = summarizeProvider(
      [
        row("a"),
        row("b", { usingExtraUsage: true }),
        row("c", { limitedUntil: at(HOUR) }),
        row("d", { needsReconnect: true, limitedUntil: at(HOUR) }),
        row("e", { limitedUntil: at(-1 * MINUTE) }),
      ],
      NOW,
    );

    expect(summary).toMatchObject({ total: 5, ready: 3, limited: 1, needsReconnect: 1 });
  });
});

describe("summarizeProvider pool", () => {
  it("averages each window over the ready accounts that report it", () => {
    const summary = summarizeProvider(
      [
        row("a", { sessionUsedPercent: 20, weeklyUsedPercent: 10 }),
        row("b", { sessionUsedPercent: 61, weeklyUsedPercent: 40 }),
        row("c", { weeklyUsedPercent: 70 }),
      ],
      NOW,
    );

    expect(summary.pool?.meters).toStrictEqual([
      { kind: "session", percent: 41, resetsAt: null, tone: "normal" },
      { kind: "weekly", percent: 40, resetsAt: null, tone: "normal" },
    ]);
  });

  it("leaves limited and disconnected accounts out of the average", () => {
    const summary = summarizeProvider(
      [
        row("ready", { weeklyUsedPercent: 30 }),
        row("limited", { weeklyUsedPercent: 100, limitedUntil: at(HOUR) }),
        row("expired", { weeklyUsedPercent: 90, needsReconnect: true }),
      ],
      NOW,
    );

    expect(summary.pool?.meters.map((meter) => meter.percent)).toStrictEqual([30]);
  });

  it("counts a window whose reset has passed as empty", () => {
    const summary = summarizeProvider(
      [
        row("a", { sessionUsedPercent: 90, sessionResetsAt: at(-1 * MINUTE) }),
        row("b", { sessionUsedPercent: 50 }),
      ],
      NOW,
    );

    expect(summary.pool?.meters).toStrictEqual([
      { kind: "session", percent: 25, resetsAt: null, tone: "normal" },
    ]);
  });

  it("tones a busy pool like a busy account", () => {
    const summary = summarizeProvider(
      [row("a", { weeklyUsedPercent: 85 }), row("b", { weeklyUsedPercent: 91 })],
      NOW,
    );

    expect(summary.pool?.meters[0]?.tone).toBe("warning");
  });

  it("names the soonest reset among limited accounts", () => {
    const summary = summarizeProvider(
      [
        row("a", { limitedUntil: at(3 * HOUR) }),
        row("b", { limitedUntil: at(HOUR) }),
        row("c", { weeklyUsedPercent: 10 }),
      ],
      NOW,
    );

    expect(summary.pool?.soonestReset).toStrictEqual(at(HOUR));
  });

  it("has no soonest reset when nothing is limited", () => {
    const summary = summarizeProvider(
      [row("a", { weeklyUsedPercent: 10 }), row("b", { weeklyUsedPercent: 20 })],
      NOW,
    );

    expect(summary.pool?.soonestReset).toBeNull();
  });

  it("has no pool when no ready account reports usage and nothing is limited", () => {
    const summary = summarizeProvider([row("a"), row("b", { usageObservedAt: null })], NOW);

    expect(summary.pool).toBeNull();
  });

  it("has no pool or next account for a single account", () => {
    const summary = summarizeProvider([row("only", { weeklyUsedPercent: 40 })], NOW);

    expect(summary).toMatchObject({ total: 1, pool: null, nextAccountId: null });
  });

  it("names the account new chats start on", () => {
    const summary = summarizeProvider(
      [row("busy", { weeklyUsedPercent: 70 }), row("idle", { weeklyUsedPercent: 5 })],
      NOW,
    );

    expect(summary.nextAccountId).toBe("idle");
  });
});

describe("summarizeProvider with model limits", () => {
  it("counts a model-limited account as ready rather than limited", () => {
    const summary = summarizeProvider(
      [
        row("fable", { scopedLimits: [{ ...scoped("fable", 100), limitedUntil: at(DAY) }] }),
        row("free"),
      ],
      NOW,
    );

    expect(summary).toMatchObject({ total: 2, ready: 2, limited: 0, needsReconnect: 0 });
  });

  it("pools each model family over the same ready accounts as the other windows", () => {
    const summary = summarizeProvider(
      [
        row("fable_limited", {
          weeklyUsedPercent: 20,
          scopedLimits: [{ ...scoped("fable", 100), limitedUntil: at(DAY) }],
        }),
        row("fable_free", { weeklyUsedPercent: 40, scopedLimits: [scoped("fable", 30)] }),
        row("no_fable", { weeklyUsedPercent: 50 }),
        row("limited", {
          limitedUntil: at(HOUR),
          weeklyUsedPercent: 100,
          scopedLimits: [scoped("fable", 50)],
        }),
        row("expired", { needsReconnect: true, scopedLimits: [scoped("fable", 90)] }),
      ],
      NOW,
    );

    expect(summary.pool?.meters).toStrictEqual([
      { kind: "weekly", percent: 37, resetsAt: null, tone: "normal" },
      {
        kind: "scoped",
        family: "fable",
        label: "Fable",
        percent: 65,
        resetsAt: null,
        tone: "normal",
      },
    ]);
  });

  it("counts a family whose reset has passed as empty", () => {
    const summary = summarizeProvider(
      [
        row("a", { scopedLimits: [{ ...scoped("fable", 80), resetsAt: at(-1 * MINUTE) }] }),
        row("b", { scopedLimits: [scoped("fable", 40)] }),
      ],
      NOW,
    );

    expect(summary.pool?.meters.map((meter) => meter.percent)).toStrictEqual([20]);
  });

  it("lists family pools as Fable, Opus, Sonnet, then the rest alphabetically", () => {
    const summary = summarizeProvider(
      [
        row("a", { scopedLimits: [scoped("sonnet", 10), scoped("haiku", 20)] }),
        row("b", { scopedLimits: [scoped("opus", 30), scoped("fable", 40), scoped("atlas", 5)] }),
      ],
      NOW,
    );

    expect(
      summary.pool?.meters.map((meter) => (meter.kind === "scoped" ? meter.family : meter.kind)),
    ).toStrictEqual(["fable", "opus", "sonnet", "atlas", "haiku"]);
  });
});
