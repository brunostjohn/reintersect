import type { UsageSnapshot } from "@reintersect/effect/ai";
import type { ModelWarmupOutcome, WarmupAccountState } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { ModelProvider } from "@reintersect/database";
import { Duration, Option } from "effect";
import {
  codexVerdict,
  observedAccount,
  preSendOutcome,
  sessionRead,
  sessionStartedBySend,
  sessionVerdict,
  toAnalyticsOutcome,
} from "./classify";

const NOW = Date.parse("2026-10-02T06:00:00.000Z");

const MINUTE = Duration.toMillis(Duration.minutes(1));

const FIVE_HOURS = Duration.toMillis(Duration.hours(5));

const account = (overrides: Partial<WarmupAccountState> = {}): WarmupAccountState => ({
  provider: ModelProvider.AnthropicClaudeCode,
  refreshFailedAt: null,
  usingExtraUsage: false,
  sessionUsedPercent: null,
  sessionResetsAt: null,
  weeklyUsedPercent: null,
  weeklyResetsAt: null,
  usageObservedAt: null,
  limitedUntil: null,
  ...overrides,
});

const codexAccount = (overrides: Partial<WarmupAccountState> = {}) =>
  account({ provider: ModelProvider.OpenAICodex, ...overrides });

const at = (millis: number) => new Date(millis);

const preSend = (state: WarmupAccountState) => preSendOutcome({ account: state, now: NOW });

describe("preSendOutcome", () => {
  it("asks for a reconnect before anything else", () => {
    expect(
      preSend(account({ refreshFailedAt: at(NOW - MINUTE), usingExtraUsage: true })),
    ).toStrictEqual(Option.some("NeedsReconnect"));
  });

  it("never spends paid extra usage while the weekly limit is still exhausted", () => {
    expect(
      preSend(
        account({
          usingExtraUsage: true,
          weeklyUsedPercent: 100,
          weeklyResetsAt: at(NOW + 3 * FIVE_HOURS),
        }),
      ),
    ).toStrictEqual(Option.some("Limited"));
  });

  it("sends past an extra usage flag left over from a limit that has since reset", () => {
    expect(
      preSend(
        account({
          usingExtraUsage: true,
          sessionUsedPercent: 100,
          sessionResetsAt: at(NOW - MINUTE),
          weeklyUsedPercent: 64,
          weeklyResetsAt: at(NOW + 3 * FIVE_HOURS),
        }),
      ),
    ).toStrictEqual(Option.none());
    expect(
      preSend(
        account({
          usingExtraUsage: true,
          weeklyUsedPercent: 100,
          weeklyResetsAt: at(NOW - MINUTE),
        }),
      ),
    ).toStrictEqual(Option.none());
  });

  it("skips a Claude account whose window is still open", () => {
    expect(preSend(account({ sessionResetsAt: at(NOW + MINUTE) }))).toStrictEqual(
      Option.some("AlreadyRunning"),
    );
  });

  it("reports a running window ahead of an account limit", () => {
    expect(
      preSend(account({ sessionResetsAt: at(NOW + MINUTE), limitedUntil: at(NOW + MINUTE) })),
    ).toStrictEqual(Option.some("AlreadyRunning"));
  });

  it("skips an account that is limited until later", () => {
    expect(preSend(account({ limitedUntil: at(NOW + MINUTE) }))).toStrictEqual(
      Option.some("Limited"),
    );
  });

  it("sends once the stored window and limit have both passed", () => {
    expect(
      preSend(account({ sessionResetsAt: at(NOW - MINUTE), limitedUntil: at(NOW - MINUTE) })),
    ).toStrictEqual(Option.none());
  });

  it("skips a Codex plan that has a weekly window but no five-hour window", () => {
    expect(
      preSend(
        codexAccount({
          usageObservedAt: at(NOW),
          weeklyUsedPercent: 12,
          weeklyResetsAt: at(NOW + 3 * FIVE_HOURS),
        }),
      ),
    ).toStrictEqual(Option.some("NoSessionWindow"));
  });

  it("sends to a Codex account that was never observed", () => {
    expect(preSend(codexAccount())).toStrictEqual(Option.none());
  });
});

describe("preSendOutcome with observed usage", () => {
  it("treats an idle Codex account's rolling reset as no window", () => {
    expect(
      preSend(
        codexAccount({
          usageObservedAt: at(NOW - MINUTE),
          sessionUsedPercent: 0,
          sessionResetsAt: at(NOW - MINUTE + FIVE_HOURS),
        }),
      ),
    ).toStrictEqual(Option.none());
  });

  it("treats Codex usage above zero as a running window", () => {
    expect(
      preSend(
        codexAccount({
          usageObservedAt: at(NOW - MINUTE),
          sessionUsedPercent: 3,
          sessionResetsAt: at(NOW - MINUTE + FIVE_HOURS),
        }),
      ),
    ).toStrictEqual(Option.some("AlreadyRunning"));
  });

  it("treats a Codex reset fixed well before observation plus five hours as running", () => {
    expect(
      preSend(
        codexAccount({
          usageObservedAt: at(NOW - MINUTE),
          sessionUsedPercent: 0,
          sessionResetsAt: at(NOW + 2 * 60 * MINUTE),
        }),
      ),
    ).toStrictEqual(Option.some("AlreadyRunning"));
  });

  it("treats a past Codex reset as no window", () => {
    expect(
      preSend(
        codexAccount({
          usageObservedAt: at(NOW - FIVE_HOURS),
          sessionUsedPercent: 40,
          sessionResetsAt: at(NOW - MINUTE),
        }),
      ),
    ).toStrictEqual(Option.none());
  });

  it("sends to a Claude account that reports only a weekly window", () => {
    expect(
      preSend(
        account({
          usageObservedAt: at(NOW),
          weeklyUsedPercent: 12,
          weeklyResetsAt: at(NOW + FIVE_HOURS),
        }),
      ),
    ).toStrictEqual(Option.none());
  });

  it("sends to a Codex account whose weekly window was never observed", () => {
    expect(preSend(codexAccount({ weeklyUsedPercent: 12 }))).toStrictEqual(Option.none());
  });
});

describe("observedAccount", () => {
  it("replaces the stored usage with the fresh snapshot", () => {
    const usage: UsageSnapshot = {
      session: Option.none(),
      weekly: Option.some({ usedPercent: 20, resetsAt: Option.some(at(NOW + FIVE_HOURS)) }),
      scoped: [],
      usingExtraUsage: false,
      planType: Option.some("pro"),
    };
    const stale = codexAccount({
      sessionUsedPercent: 50,
      sessionResetsAt: at(NOW + MINUTE),
      limitedUntil: at(NOW + MINUTE),
    });

    expect(observedAccount({ account: stale, usage, now: NOW })).toStrictEqual({
      ...stale,
      sessionUsedPercent: null,
      sessionResetsAt: null,
      weeklyUsedPercent: 20,
      weeklyResetsAt: at(NOW + FIVE_HOURS),
      usageObservedAt: at(NOW),
    });
  });
});

describe("sessionStartedBySend", () => {
  it("accepts a reset within two minutes of the send plus five hours", () => {
    expect(sessionStartedBySend({ sentAt: NOW, resetsAt: NOW + FIVE_HOURS + 90_000 })).toBe(true);
    expect(sessionStartedBySend({ sentAt: NOW, resetsAt: NOW + FIVE_HOURS - 90_000 })).toBe(true);
  });

  it("rejects a reset further than two minutes from the exact window", () => {
    const sentAt = NOW + 30 * MINUTE;

    expect(sessionStartedBySend({ sentAt, resetsAt: sentAt + FIVE_HOURS + 3 * MINUTE })).toBe(
      false,
    );
  });

  it("accepts the hour-floored reset", () => {
    const sentAt = Date.parse("2026-10-02T15:37:12.000Z");

    expect(sessionStartedBySend({ sentAt, resetsAt: Date.parse("2026-10-02T20:00:00.000Z") })).toBe(
      true,
    );
    expect(sessionStartedBySend({ sentAt, resetsAt: Date.parse("2026-10-02T20:01:30.000Z") })).toBe(
      false,
    );
  });

  it("accepts an hour-aligned reset just after the hour", () => {
    const sentAt = Date.parse("2026-10-02T15:00:42.000Z");

    expect(sessionStartedBySend({ sentAt, resetsAt: Date.parse("2026-10-02T20:00:00.000Z") })).toBe(
      true,
    );
  });
});

describe("codexVerdict", () => {
  const sentAt = NOW;

  it("is unverified without any read", () => {
    expect(codexVerdict({ sentAt, reads: [] })).toStrictEqual({
      outcome: "Unverified",
      resetsAt: Option.none(),
    });
  });

  it("is started as soon as usage shows above zero and the reset matches the send", () => {
    const resetsAt = sentAt + FIVE_HOURS + 20_000;

    expect(codexVerdict({ sentAt, reads: [{ usedPercent: 1, resetsAt }] })).toStrictEqual({
      outcome: "Started",
      resetsAt: Option.some(at(resetsAt)),
    });
  });

  it("is started when two idle reads agree on a reset near the send plus five hours", () => {
    const resetsAt = sentAt + FIVE_HOURS + 15_000;

    expect(
      codexVerdict({
        sentAt,
        reads: [
          { usedPercent: 0, resetsAt },
          { usedPercent: 0, resetsAt: resetsAt + 1000 },
        ],
      }),
    ).toStrictEqual({ outcome: "Started", resetsAt: Option.some(at(resetsAt + 1000)) });
  });

  it("is already running when usage shows a window the send did not start", () => {
    const resetsAt = sentAt + 60 * MINUTE;

    expect(codexVerdict({ sentAt, reads: [{ usedPercent: 30, resetsAt }] })).toStrictEqual({
      outcome: "AlreadyRunning",
      resetsAt: Option.some(at(resetsAt)),
    });
  });

  it("is already running when a stable reset belongs to an earlier window", () => {
    const resetsAt = sentAt + 60 * MINUTE;

    expect(
      codexVerdict({
        sentAt,
        reads: [
          { usedPercent: 0, resetsAt },
          { usedPercent: 0, resetsAt },
        ],
      }),
    ).toStrictEqual({ outcome: "AlreadyRunning", resetsAt: Option.some(at(resetsAt)) });
  });

  it("is unverified while the reset keeps rolling forward", () => {
    expect(
      codexVerdict({
        sentAt,
        reads: [
          { usedPercent: 0, resetsAt: sentAt + FIVE_HOURS + 15_000 },
          { usedPercent: 0, resetsAt: sentAt + FIVE_HOURS + 35_000 },
          { usedPercent: 0, resetsAt: sentAt + FIVE_HOURS + 55_000 },
        ],
      }).outcome,
    ).toBe("Unverified");
  });

  it("is unverified from one idle read", () => {
    expect(
      codexVerdict({ sentAt, reads: [{ usedPercent: 0, resetsAt: sentAt + FIVE_HOURS }] }).outcome,
    ).toBe("Unverified");
  });
});

describe("sessionVerdict", () => {
  const sentAt = NOW;

  it("is unverified without a session window", () => {
    expect(sessionVerdict({ sentAt, session: Option.none() }).outcome).toBe("Unverified");
  });

  it("is started when the reset matches the send", () => {
    const resetsAt = at(sentAt + FIVE_HOURS);

    expect(
      sessionVerdict({
        sentAt,
        session: Option.some({ usedPercent: 0, resetsAt: Option.some(resetsAt) }),
      }),
    ).toStrictEqual({ outcome: "Started", resetsAt: Option.some(resetsAt) });
  });

  it("is already running when the reset belongs to an earlier window", () => {
    const resetsAt = at(sentAt + 90 * MINUTE);

    expect(
      sessionVerdict({
        sentAt,
        session: Option.some({ usedPercent: 40, resetsAt: Option.some(resetsAt) }),
      }),
    ).toStrictEqual({ outcome: "AlreadyRunning", resetsAt: Option.some(resetsAt) });
  });
});

describe("sessionRead", () => {
  it("keeps only a session window with a reset", () => {
    const resetsAt = at(NOW + FIVE_HOURS);
    const usage: UsageSnapshot = {
      session: Option.some({ usedPercent: 4, resetsAt: Option.some(resetsAt) }),
      weekly: Option.none(),
      scoped: [],
      usingExtraUsage: false,
      planType: Option.none(),
    };

    expect(sessionRead(usage)).toStrictEqual(
      Option.some({ usedPercent: 4, resetsAt: resetsAt.getTime() }),
    );
    expect(sessionRead({ ...usage, session: Option.none() })).toStrictEqual(Option.none());
  });
});

describe("toAnalyticsOutcome", () => {
  it("maps every stored outcome to its snake case category", () => {
    const outcomes: ReadonlyArray<ModelWarmupOutcome> = [
      "Started",
      "AlreadyRunning",
      "NoSessionWindow",
      "NeedsReconnect",
      "Limited",
      "Unverified",
      "Failed",
      "Missed",
    ];

    expect(outcomes.map(toAnalyticsOutcome)).toStrictEqual([
      "started",
      "already_running",
      "no_session_window",
      "needs_reconnect",
      "limited",
      "unverified",
      "failed",
      "missed",
    ]);
  });
});
