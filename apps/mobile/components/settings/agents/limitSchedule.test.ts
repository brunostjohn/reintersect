/// <reference types="jest" />

import type { ProviderAccountRecord } from "./providerAccounts";
import { Option } from "effect";
import {
  eligibleProviders,
  scheduleDraft,
  toggleProvider,
  toggleWeekday,
  warmupStatus,
} from "./limitSchedule";

jest.mock("@/lib/calendarTime", () => ({ CLOCK_HOUR_OPTIONS: {} }));

const NOW = Date.UTC(2026, 9, 6, 12);
const HOUR = 3_600_000;

const record = (overrides: Partial<ProviderAccountRecord> = {}) =>
  ({
    id: "account-a",
    provider: "AnthropicClaudeCode",
    usageObservedAt: null,
    sessionUsedPercent: null,
    sessionResetsAt: null,
    weeklyUsedPercent: null,
    weeklyResetsAt: null,
    warmupOutcome: null,
    warmupAt: null,
    warmupResetsAt: null,
    ...overrides,
  }) as ProviderAccountRecord;

describe("limit schedule", () => {
  it("offers only providers with a 5-hour window", () => {
    const codexWithoutWindow = record({
      id: "codex",
      provider: "OpenAICodex",
      usageObservedAt: NOW,
      weeklyUsedPercent: 20,
    });

    expect(eligibleProviders([record(), codexWithoutWindow])).toEqual(["AnthropicClaudeCode"]);
    expect(eligibleProviders([record(), record({ id: "codex", provider: "OpenAICodex" })])).toEqual(
      ["AnthropicClaudeCode", "OpenAICodex"],
    );
  });

  it("starts from the weekday default and keeps stored providers that are still eligible", () => {
    const eligible = ["AnthropicClaudeCode", "OpenAICodex"] as const;
    const fresh = scheduleDraft({ schedule: Option.none(), eligible, timeZone: "Europe/Dublin" });

    expect(fresh).toEqual({
      enabled: false,
      resetMinute: 660,
      weekdays: [1, 2, 3, 4, 5],
      providers: eligible,
      timeZone: "Europe/Dublin",
    });
    expect(
      scheduleDraft({
        schedule: Option.some({
          enabled: true,
          resetMinute: 480,
          weekdays: [1],
          providers: ["OpenAICodex"],
        }),
        eligible,
        timeZone: "Europe/Dublin",
      }).providers,
    ).toEqual(["OpenAICodex"]);
  });

  it("toggles days and accounts but never empties either list", () => {
    const draft = scheduleDraft({
      schedule: Option.none(),
      eligible: ["AnthropicClaudeCode"],
      timeZone: "UTC",
    });

    expect(Option.getOrThrow(toggleWeekday(draft, 0)).weekdays).toEqual([0, 1, 2, 3, 4, 5]);
    expect(Option.getOrThrow(toggleWeekday(draft, 3)).weekdays).toEqual([1, 2, 4, 5]);
    expect(Option.isNone(toggleWeekday({ ...draft, weekdays: [2] }, 2))).toBe(true);
    expect(
      Option.isNone(toggleProvider(draft, ["AnthropicClaudeCode"], "AnthropicClaudeCode")),
    ).toBe(true);
    expect(
      Option.getOrThrow(
        toggleProvider(draft, ["AnthropicClaudeCode", "OpenAICodex"], "OpenAICodex"),
      ).providers,
    ).toEqual(["AnthropicClaudeCode", "OpenAICodex"]);
  });

  it("reports the latest warm-up for a day, then forgets it", () => {
    expect(
      warmupStatus(
        record({ warmupOutcome: "Started", warmupAt: NOW - HOUR, warmupResetsAt: NOW + 4 * HOUR }),
        NOW,
      ),
    ).toEqual(Option.some({ kind: "started", at: NOW - HOUR, resetsAt: NOW + 4 * HOUR }));
    expect(warmupStatus(record({ warmupOutcome: "Started", warmupAt: NOW }), NOW)).toEqual(
      Option.some({ kind: "unverified", at: NOW }),
    );
    expect(
      warmupStatus(record({ warmupOutcome: "Failed", warmupAt: NOW - 25 * HOUR }), NOW),
    ).toEqual(Option.none());
  });
});
