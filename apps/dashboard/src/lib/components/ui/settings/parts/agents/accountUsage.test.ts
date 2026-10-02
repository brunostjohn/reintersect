import type {
  ProviderRow,
  ScopedLimit,
} from "$lib/components/ui/settings/parts/agents/providerRow";
import { describe, expect, it } from "vitest";
import {
  accountUsage,
  formatLimitedUntil,
} from "$lib/components/ui/settings/parts/agents/accountUsage";

const MINUTE = 60 * 1000;

const HOUR = 60 * MINUTE;

const DAY = 24 * HOUR;

const NOW = new Date(2026, 8, 30, 12, 0, 0);

const at = (offset: number) => new Date(NOW.getTime() + offset);

const row = (overrides: Partial<ProviderRow> = {}): ProviderRow => ({
  id: "auth_claude_1",
  provider: "AnthropicClaudeCode",
  accountEmail: "bruno@reintersect.com",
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

describe("accountUsage meters", () => {
  it("shows the 5-hour window before the weekly one", () => {
    const usage = accountUsage(
      row({
        sessionUsedPercent: 51,
        sessionResetsAt: at(2 * HOUR),
        weeklyUsedPercent: 14,
        weeklyResetsAt: at(4 * DAY),
      }),
      NOW,
    );

    expect(usage.meters).toStrictEqual([
      { kind: "session", percent: 51, resetsAt: at(2 * HOUR), tone: "normal" },
      { kind: "weekly", percent: 14, resetsAt: at(4 * DAY), tone: "normal" },
    ]);
  });

  it("shows only the windows the plan has", () => {
    const usage = accountUsage(row({ weeklyUsedPercent: 96, weeklyResetsAt: at(DAY) }), NOW);

    expect(usage.meters.map((meter) => meter.kind)).toStrictEqual(["weekly"]);
  });

  it("clamps percentages into 0 to 100 and rounds them for display", () => {
    const usage = accountUsage(row({ sessionUsedPercent: 103.4, weeklyUsedPercent: -2 }), NOW);

    expect(usage.meters.map((meter) => meter.percent)).toStrictEqual([100, 0]);
  });

  it("drops a window back to 0% once its reset has passed", () => {
    const usage = accountUsage(
      row({ sessionUsedPercent: 88, sessionResetsAt: at(-1 * MINUTE) }),
      NOW,
    );

    expect(usage.meters).toStrictEqual([
      { kind: "session", percent: 0, resetsAt: null, tone: "normal" },
    ]);
  });

  it("keeps the reading when the provider did not say when the window resets", () => {
    const usage = accountUsage(row({ sessionUsedPercent: 40 }), NOW);

    expect(usage.meters[0]).toMatchObject({ percent: 40, resetsAt: null });
  });

  it.each([
    [79, "normal"],
    [80, "warning"],
    [99, "warning"],
    [100, "critical"],
    [120, "critical"],
  ])("tones %d%% as %s", (percent, tone) => {
    const usage = accountUsage(row({ weeklyUsedPercent: percent }), NOW);

    expect(usage.meters[0]?.tone).toBe(tone);
  });

  it("tones each window by its own reading while the account is limited", () => {
    const usage = accountUsage(
      row({ sessionUsedPercent: 100, weeklyUsedPercent: 60, limitedUntil: at(HOUR) }),
      NOW,
    );

    expect(usage.status).toBe("limited");
    expect(usage.meters.map((meter) => meter.tone)).toStrictEqual(["critical", "normal"]);
  });

  it("keeps a full window amber while the account spends extra usage", () => {
    const usage = accountUsage(
      row({ sessionUsedPercent: 23, weeklyUsedPercent: 100, usingExtraUsage: true }),
      NOW,
    );

    expect(usage.meters.map((meter) => meter.tone)).toStrictEqual(["normal", "warning"]);
  });
});

const fable = (overrides: Partial<ScopedLimit> = {}): ScopedLimit => ({
  family: "fable",
  label: "Fable",
  usedPercent: 40,
  resetsAt: at(3 * DAY),
  limitedUntil: null,
  ...overrides,
});

describe("accountUsage model-scoped meters", () => {
  it("adds a meter per model family after the 5-hour and weekly windows", () => {
    const usage = accountUsage(
      row({ sessionUsedPercent: 36, weeklyUsedPercent: 88, scopedLimits: [fable()] }),
      NOW,
    );

    expect(usage.meters).toStrictEqual([
      { kind: "session", percent: 36, resetsAt: null, tone: "normal" },
      { kind: "weekly", percent: 88, resetsAt: null, tone: "warning" },
      {
        kind: "scoped",
        family: "fable",
        label: "Fable",
        percent: 40,
        resetsAt: at(3 * DAY),
        tone: "normal",
      },
    ]);
  });

  it("shows no meter for a family without a reading", () => {
    const usage = accountUsage(
      row({ scopedLimits: [fable({ usedPercent: null, limitedUntil: at(DAY) })] }),
      NOW,
    );

    expect(usage.meters).toStrictEqual([]);
  });

  it("drops a family back to 0% once its reset has passed", () => {
    const usage = accountUsage(
      row({ scopedLimits: [fable({ usedPercent: 100, resetsAt: at(-1 * MINUTE) })] }),
      NOW,
    );

    expect(usage.meters[0]).toMatchObject({ percent: 0, resetsAt: null, tone: "normal" });
    expect(usage.status).toBe("ok");
  });

  it("tones only the limited family critical", () => {
    const usage = accountUsage(
      row({
        weeklyUsedPercent: 30,
        scopedLimits: [fable({ usedPercent: 60, limitedUntil: at(DAY) })],
      }),
      NOW,
    );

    expect(usage.meters.map((meter) => meter.tone)).toStrictEqual(["normal", "critical"]);
  });

  it("tones a family by its own reading while the whole account is limited", () => {
    const usage = accountUsage(
      row({ limitedUntil: at(HOUR), scopedLimits: [fable({ usedPercent: 10 })] }),
      NOW,
    );

    expect(usage.meters[0]?.tone).toBe("normal");
  });
});

describe("accountUsage model limit", () => {
  it("flags a limited family and says until when", () => {
    const usage = accountUsage(
      row({ scopedLimits: [fable({ usedPercent: 100, limitedUntil: at(2 * DAY) })] }),
      NOW,
    );

    expect(usage.status).toBe("modelLimited");
    expect(usage.modelLimit).toStrictEqual({ label: "Fable", until: at(2 * DAY) });
  });

  it("treats a family at 100% as limited until it resets", () => {
    const usage = accountUsage(
      row({ scopedLimits: [fable({ usedPercent: 100, resetsAt: at(DAY) })] }),
      NOW,
    );

    expect(usage.status).toBe("modelLimited");
    expect(usage.modelLimit).toStrictEqual({ label: "Fable", until: at(DAY) });
  });

  it("does not guess an end for a full family with no reset", () => {
    const usage = accountUsage(
      row({ scopedLimits: [fable({ usedPercent: 100, resetsAt: null })] }),
      NOW,
    );

    expect(usage.status).toBe("ok");
    expect(usage.modelLimit).toBeNull();
  });

  it("forgets a model limit that has already lifted", () => {
    const usage = accountUsage(
      row({ scopedLimits: [fable({ usedPercent: 70, limitedUntil: at(-1 * MINUTE) })] }),
      NOW,
    );

    expect(usage.status).toBe("ok");
  });

  it("puts an account-wide limit ahead of a model limit", () => {
    const usage = accountUsage(
      row({
        limitedUntil: at(HOUR),
        scopedLimits: [fable({ usedPercent: 100, limitedUntil: at(DAY) })],
      }),
      NOW,
    );

    expect(usage.status).toBe("limited");
  });

  it("puts a model limit ahead of extra usage", () => {
    const usage = accountUsage(
      row({
        usingExtraUsage: true,
        scopedLimits: [fable({ usedPercent: 100, limitedUntil: at(DAY) })],
      }),
      NOW,
    );

    expect(usage.status).toBe("modelLimited");
  });
});

describe("accountUsage status", () => {
  it("is ok for a healthy account", () => {
    expect(accountUsage(row(), NOW).status).toBe("ok");
  });

  it("puts reconnection ahead of a limit and extra usage", () => {
    const usage = accountUsage(
      row({ needsReconnect: true, limitedUntil: at(HOUR), usingExtraUsage: true }),
      NOW,
    );

    expect(usage.status).toBe("needsReconnect");
  });

  it("puts a limit ahead of extra usage and says until when", () => {
    const usage = accountUsage(row({ limitedUntil: at(HOUR), usingExtraUsage: true }), NOW);

    expect(usage.status).toBe("limited");
    expect(usage.limitedUntil).toStrictEqual(at(HOUR));
  });

  it("forgets a limit that has already lifted", () => {
    const usage = accountUsage(row({ limitedUntil: at(-1 * MINUTE) }), NOW);

    expect(usage.status).toBe("ok");
    expect(usage.limitedUntil).toBeNull();
  });

  it("reports extra usage when that is all that is going on", () => {
    expect(accountUsage(row({ usingExtraUsage: true }), NOW).status).toBe("extraUsage");
  });
});

describe("accountUsage freshness", () => {
  it("is not stale within the hour", () => {
    expect(accountUsage(row({ usageObservedAt: at(-59 * MINUTE) }), NOW).staleSince).toBeNull();
  });

  it("is stale once the reading is more than an hour old", () => {
    const observed = at(-3 * HOUR);

    expect(accountUsage(row({ usageObservedAt: observed }), NOW).staleSince).toStrictEqual(
      observed,
    );
  });

  it("has no usage until the account has reported some", () => {
    const usage = accountUsage(row({ usageObservedAt: null }), NOW);

    expect(usage.hasUsage).toBe(false);
    expect(usage.staleSince).toBeNull();
  });
});

describe("accountUsage plan label", () => {
  it.each([
    ["max_20x", "Max 20x"],
    ["max_5x", "Max 5x"],
    ["max", "Max"],
    ["pro", "Pro"],
    ["plus", "Plus"],
    ["team", "Team"],
    ["business", "Business"],
    ["enterprise", "Enterprise"],
    ["PRO", "Pro"],
  ])("labels %s as %s", (planType, label) => {
    expect(accountUsage(row({ planType }), NOW).planLabel).toBe(label);
  });

  it("shows no plan for an unknown or missing plan type", () => {
    expect(accountUsage(row({ planType: "free_trial" }), NOW).planLabel).toBeNull();
    expect(accountUsage(row({ planType: null }), NOW).planLabel).toBeNull();
  });

  it("prefers the provider's own plan name over the plan type", () => {
    const usage = accountUsage(row({ planType: "team", planName: "Business" }), NOW);

    expect(usage.planLabel).toBe("Business");
  });

  it("shows a plan name the plan type mapping does not know", () => {
    const usage = accountUsage(row({ planType: "free_trial", planName: "Free trial" }), NOW);

    expect(usage.planLabel).toBe("Free trial");
  });

  it("falls back to the plan type when the provider gave no plan name", () => {
    expect(accountUsage(row({ planType: "max_20x", planName: null }), NOW).planLabel).toBe(
      "Max 20x",
    );
  });
});

describe("accountUsage account label", () => {
  it("labels a personal account as personal, whatever organization it reports", () => {
    const usage = accountUsage(
      row({ accountKind: "Personal", organizationName: "bruno@reintersect.com's Organization" }),
      NOW,
    );

    expect(usage.accountLabel).toStrictEqual({ kind: "personal" });
  });

  it("labels a work account with its organization name", () => {
    const usage = accountUsage(
      row({ accountKind: "Organization", organizationName: "Acme Inc" }),
      NOW,
    );

    expect(usage.accountLabel).toStrictEqual({ kind: "organization", name: "Acme Inc" });
  });

  it("keeps a work account without a name as a work account", () => {
    const usage = accountUsage(row({ accountKind: "Organization", organizationName: null }), NOW);

    expect(usage.accountLabel).toStrictEqual({ kind: "organization", name: null });
  });

  it("has no label until the account kind is known", () => {
    const usage = accountUsage(row({ accountKind: null, organizationName: "Acme Inc" }), NOW);

    expect(usage.accountLabel).toBeNull();
  });
});

describe("formatLimitedUntil", () => {
  it("gives just the time when the limit lifts later today", () => {
    expect(formatLimitedUntil(new Date(2026, 8, 30, 15, 40), NOW)).toBe("3:40 PM");
  });

  it("adds the weekday when the limit lifts on another day", () => {
    expect(formatLimitedUntil(new Date(2026, 9, 2, 9, 0), NOW)).toBe("Fri 9:00 AM");
  });
});
