import { DEFAULT_RESET_MINUTE, DEFAULT_WARMUP_WEEKDAYS } from "@reintersect/effect/clientUtils";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  eligibleProviders,
  hasSessionWindow,
  type LimitScheduleRecord,
  minuteLabel,
  RESET_TIME_OPTIONS,
  scheduleDraft,
  WEEKDAY_ORDER,
  warmupStatus,
  weekdayLabel,
} from "$lib/components/ui/settings/parts/agents/limitSchedule";
import {
  type ConnectedProviderRecord,
  toProviderRow,
} from "$lib/components/ui/settings/parts/agents/providerRow";

const MINUTE = 60 * 1000;

const HOUR = 60 * MINUTE;

const DAY = 24 * HOUR;

const NOW = Date.UTC(2026, 8, 30, 12, 0, 0);

const LOCAL_MONDAY = new Date(2026, 8, 28);

const row = (overrides: Partial<ConnectedProviderRecord> = {}) =>
  toProviderRow({
    id: "auth_codex_1",
    provider: "OpenAICodex",
    refreshFailedAt: null,
    createdAt: NOW - 30 * DAY,
    ...overrides,
  });

const claude = (overrides: Partial<ConnectedProviderRecord> = {}) =>
  row({ id: "auth_claude_1", provider: "AnthropicClaudeCode", ...overrides });

const weeklyOnly = {
  usageObservedAt: NOW - 5 * MINUTE,
  weeklyUsedPercent: 34,
  weeklyResetsAt: NOW + 3 * DAY,
} as const;

const stored = (overrides: Partial<LimitScheduleRecord> = {}): LimitScheduleRecord => ({
  enabled: true,
  resetMinute: 540,
  weekdays: [1, 3, 5],
  providers: ["AnthropicClaudeCode", "OpenAICodex"],
  timeZone: "America/New_York",
  nextRunAt: NOW + DAY,
  ...overrides,
});

const warmedUp = (overrides: Partial<ConnectedProviderRecord>) =>
  claude({ warmupAt: NOW - HOUR, ...overrides });

describe("reset time options", () => {
  it("offers every whole hour of the day", () => {
    expect(RESET_TIME_OPTIONS).toHaveLength(24);
    expect(RESET_TIME_OPTIONS[0]).toBe(0);
    expect(RESET_TIME_OPTIONS[1]).toBe(60);
    expect(RESET_TIME_OPTIONS.at(-1)).toBe(1380);
  });
});

describe("minuteLabel", () => {
  it("labels a minute of the day as a clock time", () => {
    expect(minuteLabel(360)).toContain("6");
  });

  it("formats the wall-clock time whatever zone the browser is in", () => {
    const clock = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" });

    expect(minuteLabel(360)).toBe(clock.format(new Date(2026, 0, 1, 6, 0)));
    expect(minuteLabel(0)).toBe(clock.format(new Date(2026, 0, 1, 0, 0)));
    expect(minuteLabel(1380)).toBe(clock.format(new Date(2026, 0, 1, 23, 0)));
  });
});

describe("weekdays", () => {
  it("starts the week on Monday and ends it on Sunday", () => {
    expect(WEEKDAY_ORDER).toStrictEqual([1, 2, 3, 4, 5, 6, 0]);
  });

  it("names Cron weekday 1 Monday", () => {
    const monday = new Intl.DateTimeFormat("en-US", { weekday: "short" }).format(LOCAL_MONDAY);

    expect(weekdayLabel(1, "short")).toBe(monday);
  });

  it.each(["narrow", "short", "long"] as const)("names each day in week order (%s)", (width) => {
    const names = new Intl.DateTimeFormat("en-US", { weekday: width });
    const week = WEEKDAY_ORDER.map(
      (_, index) =>
        new Date(
          LOCAL_MONDAY.getFullYear(),
          LOCAL_MONDAY.getMonth(),
          LOCAL_MONDAY.getDate() + index,
        ),
    );

    expect(WEEKDAY_ORDER.map((weekday) => weekdayLabel(weekday, width))).toStrictEqual(
      week.map((day) => names.format(day)),
    );
  });
});

describe("hasSessionWindow", () => {
  it("always counts a Claude account, even one that reported no 5-hour window", () => {
    expect(hasSessionWindow(claude({ ...weeklyOnly, warmupOutcome: "NoSessionWindow" }))).toBe(
      true,
    );
  });

  it("counts a Codex account whose stale no-window warm-up predates usage with a 5-hour window", () => {
    expect(
      hasSessionWindow(
        row({ ...weeklyOnly, sessionUsedPercent: 3, warmupOutcome: "NoSessionWindow" }),
      ),
    ).toBe(true);
  });

  it("excludes a Codex account whose no-window warm-up matches its weekly-only usage", () => {
    expect(hasSessionWindow(row({ ...weeklyOnly, warmupOutcome: "NoSessionWindow" }))).toBe(false);
  });

  it("excludes a Codex account whose observed usage has a weekly window and no 5-hour one", () => {
    expect(hasSessionWindow(row(weeklyOnly))).toBe(false);
  });

  it("treats a weekly reset alone as a weekly window", () => {
    expect(
      hasSessionWindow(row({ usageObservedAt: NOW - 5 * MINUTE, weeklyResetsAt: NOW + DAY })),
    ).toBe(false);
  });

  it("counts a Codex account whose observed usage has a 5-hour window", () => {
    expect(hasSessionWindow(row({ ...weeklyOnly, sessionUsedPercent: 12 }))).toBe(true);
  });

  it("treats a 5-hour reset alone as a 5-hour window", () => {
    expect(hasSessionWindow(row({ ...weeklyOnly, sessionResetsAt: NOW + HOUR }))).toBe(true);
  });

  it("counts a brand-new Codex account with no observed usage", () => {
    expect(hasSessionWindow(row())).toBe(true);
  });

  it("counts a Codex account whose weekly usage was never observed", () => {
    expect(hasSessionWindow(row({ ...weeklyOnly, usageObservedAt: null }))).toBe(true);
  });

  it("counts a Codex account observed with no windows at all", () => {
    expect(hasSessionWindow(row({ usageObservedAt: NOW - 5 * MINUTE }))).toBe(true);
  });

  it("counts a Codex account whose last warm-up had another outcome", () => {
    expect(hasSessionWindow(row({ warmupOutcome: "AlreadyRunning" }))).toBe(true);
  });
});

describe("eligibleProviders", () => {
  it("lists Claude before Codex whatever order the accounts arrive in", () => {
    expect(eligibleProviders([row(), claude()])).toStrictEqual([
      "AnthropicClaudeCode",
      "OpenAICodex",
    ]);
  });

  it("lists a provider once however many accounts it has", () => {
    expect(
      eligibleProviders([
        claude({ id: "claude_1" }),
        claude({ id: "claude_2" }),
        row({ id: "codex_1" }),
        row({ id: "codex_2" }),
      ]),
    ).toStrictEqual(["AnthropicClaudeCode", "OpenAICodex"]);
  });

  it("leaves out a provider when none of its accounts has a 5-hour window", () => {
    expect(
      eligibleProviders([
        claude(),
        row({ id: "codex_1", ...weeklyOnly }),
        row({ id: "codex_2", ...weeklyOnly, warmupOutcome: "NoSessionWindow" }),
      ]),
    ).toStrictEqual(["AnthropicClaudeCode"]);
  });

  it("keeps a provider when one of its accounts has a 5-hour window", () => {
    expect(
      eligibleProviders([row({ id: "codex_1", ...weeklyOnly }), row({ id: "codex_2" })]),
    ).toStrictEqual(["OpenAICodex"]);
  });

  it("has nothing eligible when nothing is connected", () => {
    expect(eligibleProviders([])).toStrictEqual([]);
  });
});

describe("scheduleDraft", () => {
  it("starts switched off at the defaults for every eligible provider", () => {
    expect(
      scheduleDraft({
        schedule: Option.none(),
        eligible: ["AnthropicClaudeCode", "OpenAICodex"],
        browserTimeZone: "Europe/Dublin",
      }),
    ).toStrictEqual({
      enabled: false,
      resetMinute: DEFAULT_RESET_MINUTE,
      weekdays: DEFAULT_WARMUP_WEEKDAYS,
      providers: ["AnthropicClaudeCode", "OpenAICodex"],
      timeZone: "Europe/Dublin",
    });
  });

  it("uses the saved schedule in the browser's time zone", () => {
    expect(
      scheduleDraft({
        schedule: Option.some(stored()),
        eligible: ["AnthropicClaudeCode", "OpenAICodex"],
        browserTimeZone: "Europe/Dublin",
      }),
    ).toStrictEqual({
      enabled: true,
      resetMinute: 540,
      weekdays: [1, 3, 5],
      providers: ["AnthropicClaudeCode", "OpenAICodex"],
      timeZone: "Europe/Dublin",
    });
  });

  it("keeps only the saved providers that are still eligible, in provider order", () => {
    const draft = scheduleDraft({
      schedule: Option.some(stored({ providers: ["OpenAICodex", "AnthropicClaudeCode"] })),
      eligible: ["AnthropicClaudeCode"],
      browserTimeZone: "Europe/Dublin",
    });

    expect(draft.providers).toStrictEqual(["AnthropicClaudeCode"]);
  });

  it("falls back to every eligible provider when none of the saved ones is eligible", () => {
    const draft = scheduleDraft({
      schedule: Option.some(stored({ providers: ["OpenAICodex"] })),
      eligible: ["AnthropicClaudeCode"],
      browserTimeZone: "Europe/Dublin",
    });

    expect(draft.providers).toStrictEqual(["AnthropicClaudeCode"]);
  });
});

describe("warmupStatus", () => {
  it("reports a confirmed start with its reset time", () => {
    expect(
      warmupStatus(warmedUp({ warmupOutcome: "Started", warmupResetsAt: NOW + 4 * HOUR }), NOW),
    ).toEqual(Option.some({ kind: "started", at: NOW - HOUR, resetsAt: NOW + 4 * HOUR }));
  });

  it("treats a start without a reset time as unverified", () => {
    expect(warmupStatus(warmedUp({ warmupOutcome: "Started" }), NOW)).toEqual(
      Option.some({ kind: "unverified", at: NOW - HOUR }),
    );
  });

  it.each([
    ["AlreadyRunning", { kind: "alreadyRunning" }],
    ["NeedsReconnect", { kind: "needsReconnect" }],
    ["Limited", { kind: "limited" }],
    ["NoSessionWindow", { kind: "noWindow" }],
    ["Unverified", { kind: "unverified", at: NOW - HOUR }],
    ["Failed", { kind: "failed", at: NOW - HOUR }],
    ["Missed", { kind: "missed", at: NOW - HOUR }],
  ] as const)("maps %s", (outcome, status) => {
    expect(warmupStatus(warmedUp({ warmupOutcome: outcome }), NOW)).toEqual(Option.some(status));
  });

  it("still shows a warm-up exactly a day old", () => {
    expect(
      Option.isSome(warmupStatus(claude({ warmupOutcome: "Failed", warmupAt: NOW - DAY }), NOW)),
    ).toBe(true);
  });

  it("hides a warm-up older than a day", () => {
    expect(
      warmupStatus(claude({ warmupOutcome: "Failed", warmupAt: NOW - DAY - MINUTE }), NOW),
    ).toEqual(Option.none());
  });

  it("shows nothing for an account that was never warmed up", () => {
    expect(warmupStatus(claude(), NOW)).toEqual(Option.none());
  });

  it("shows nothing without an outcome", () => {
    expect(warmupStatus(warmedUp({}), NOW)).toEqual(Option.none());
  });

  it("shows nothing without a warm-up time", () => {
    expect(warmupStatus(claude({ warmupOutcome: "Started" }), NOW)).toEqual(Option.none());
  });
});
