import type { AccountScopedLimit, ModelAccount } from "#types/modelAuth";
import { describe, expect, it } from "@effect/vitest";
import { Array, HashSet, Option } from "effect";
import {
  blockedUntil,
  earliestLimited,
  headroomScore,
  pickByHeadroom,
  usableAccounts,
} from "#services/modelAccounts/rank";

const NOW = new Date("2026-09-30T12:00:00Z");
const PAST = new Date("2026-09-30T11:00:00Z");
const FUTURE = new Date("2026-09-30T13:00:00Z");
const LATER = new Date("2026-09-30T14:00:00Z");

const BASE_ACCOUNT: ModelAccount = {
  id: "account",
  provider: "AnthropicClaudeCode",
  createdAt: new Date("2026-01-01T00:00:00Z"),
  refreshFailedAt: Option.none(),
  limitedUntil: Option.none(),
  session: Option.none(),
  weekly: Option.none(),
  usingExtraUsage: false,
  usageObservedAt: Option.none(),
  kind: Option.none(),
  scoped: [],
};

const account = (overrides: Partial<ModelAccount>) => ({ ...BASE_ACCOUNT, ...overrides });

const usage = (usedPercent: number, resetsAt?: Date) =>
  Option.some({ usedPercent, resetsAt: Option.fromNullable(resetsAt) });

const FABLE = Option.some("fable");

const fableLimit = (overrides: Partial<AccountScopedLimit>): AccountScopedLimit => ({
  family: "fable",
  label: "Fable",
  usedPercent: Option.none(),
  resetsAt: Option.none(),
  limitedUntil: Option.none(),
  ...overrides,
});

const ids = (accounts: readonly ModelAccount[]) => Array.map(accounts, ({ id }) => id);

const pickedId = (picked: Option.Option<ModelAccount>) => Option.map(picked, ({ id }) => id);

describe("usableAccounts", () => {
  it("keeps only accounts that are not excluded, failed, limited, or missing the model", () => {
    const accounts = [
      account({ id: "ready" }),
      account({ id: "excluded" }),
      account({ id: "refresh-failed", refreshFailedAt: Option.some(PAST) }),
      account({ id: "limited", limitedUntil: Option.some(FUTURE) }),
      account({ id: "limit-expired", limitedUntil: Option.some(PAST) }),
      account({ id: "limit-ends-now", limitedUntil: Option.some(NOW) }),
      account({ id: "unsupported" }),
    ];

    const usable = usableAccounts({
      accounts,
      now: NOW,
      exclude: HashSet.make("excluded"),
      supportsModel: (accountId) => accountId !== "unsupported",
      family: Option.none(),
    });

    expect(ids(usable)).toEqual(["ready", "limit-expired", "limit-ends-now"]);
  });

  it("drops accounts whose limit on the requested model family is still in force", () => {
    const accounts = [
      account({ id: "fable-limited", scoped: [fableLimit({ limitedUntil: Option.some(FUTURE) })] }),
      account({ id: "fable-full", scoped: [fableLimit({ usedPercent: Option.some(100) })] }),
      account({
        id: "fable-full-until-later",
        scoped: [fableLimit({ usedPercent: Option.some(100), resetsAt: Option.some(LATER) })],
      }),
      account({
        id: "fable-full-but-reset",
        scoped: [fableLimit({ usedPercent: Option.some(100), resetsAt: Option.some(PAST) })],
      }),
      account({
        id: "fable-limit-expired",
        scoped: [fableLimit({ limitedUntil: Option.some(PAST) })],
      }),
      account({ id: "fable-busy", scoped: [fableLimit({ usedPercent: Option.some(99) })] }),
      account({ id: "fable-untracked" }),
    ];
    const usableFor = (family: Option.Option<string>) =>
      ids(
        usableAccounts({
          accounts,
          now: NOW,
          exclude: HashSet.empty(),
          supportsModel: () => true,
          family,
        }),
      );

    expect(usableFor(FABLE)).toEqual([
      "fable-full-but-reset",
      "fable-limit-expired",
      "fable-busy",
      "fable-untracked",
    ]);
    expect(usableFor(Option.some("haiku"))).toEqual(ids(accounts));
    expect(usableFor(Option.none())).toEqual(ids(accounts));
  });

  it("drops an account whose session or weekly window is full until that window resets", () => {
    const accounts = [
      account({ id: "weekly-full", weekly: usage(100, LATER) }),
      account({ id: "session-full", session: usage(100, FUTURE), weekly: usage(40, LATER) }),
      account({ id: "full-without-reset", weekly: usage(100) }),
      account({ id: "full-but-reset", weekly: usage(100, PAST) }),
      account({ id: "full-on-extra-usage", weekly: usage(100, LATER), usingExtraUsage: true }),
      account({ id: "nearly-full", session: usage(99, FUTURE), weekly: usage(99, LATER) }),
    ];

    const usable = usableAccounts({
      accounts,
      now: NOW,
      exclude: HashSet.empty(),
      supportsModel: () => true,
      family: Option.none(),
    });

    expect(ids(usable)).toEqual(["full-but-reset", "full-on-extra-usage", "nearly-full"]);
  });
});

describe("headroomScore", () => {
  const score = (scored: ModelAccount, family = Option.none<string>()) =>
    headroomScore({ account: scored, now: NOW, family });

  it("scores an account without usage windows as zero", () => {
    expect(score(account({}))).toBe(0);
  });

  it("takes the fuller of the session and weekly windows", () => {
    const scored = account({ session: usage(30, FUTURE), weekly: usage(70, LATER) });

    expect(score(scored)).toBe(70);
  });

  it("treats a window whose reset has passed as empty", () => {
    const reset = account({ session: usage(95, PAST), weekly: usage(40, FUTURE) });
    const allReset = account({ session: usage(95, PAST), weekly: usage(80, NOW) });

    expect(score(reset)).toBe(40);
    expect(score(allReset)).toBe(0);
  });

  it("keeps a window without a known reset", () => {
    expect(score(account({ weekly: usage(55) }))).toBe(55);
  });

  it("counts the requested family's scoped usage and ignores other families", () => {
    const scored = account({
      session: usage(30, FUTURE),
      scoped: [fableLimit({ usedPercent: Option.some(90), resetsAt: Option.some(LATER) })],
    });

    expect(score(scored, FABLE)).toBe(90);
    expect(score(scored, Option.some("haiku"))).toBe(30);
    expect(score(scored)).toBe(30);
  });

  it("treats a scoped window whose reset has passed as empty", () => {
    const scored = account({
      weekly: usage(20, LATER),
      scoped: [fableLimit({ usedPercent: Option.some(100), resetsAt: Option.some(PAST) })],
    });

    expect(score(scored, FABLE)).toBe(20);
  });
});

describe("pickByHeadroom", () => {
  it("picks the account with the most headroom", () => {
    const picked = pickByHeadroom({
      accounts: [
        account({ id: "busy", session: usage(80, FUTURE) }),
        account({ id: "idle", session: usage(10, FUTURE) }),
      ],
      now: NOW,
      family: Option.none(),
    });

    expect(pickedId(picked)).toEqual(Option.some("idle"));
  });

  it("prefers the account with more room on the requested family", () => {
    const picked = pickByHeadroom({
      accounts: [
        account({
          id: "fable-heavy",
          session: usage(10, FUTURE),
          scoped: [fableLimit({ usedPercent: Option.some(80), resetsAt: Option.some(LATER) })],
        }),
        account({ id: "fable-light", session: usage(40, FUTURE) }),
      ],
      now: NOW,
      family: FABLE,
    });

    expect(pickedId(picked)).toEqual(Option.some("fable-light"));
  });

  it("ranks an account on extra usage last even at zero percent", () => {
    const picked = pickByHeadroom({
      accounts: [
        account({ id: "extra", usingExtraUsage: true }),
        account({ id: "nearly-full", session: usage(95, FUTURE) }),
      ],
      now: NOW,
      family: Option.none(),
    });

    expect(pickedId(picked)).toEqual(Option.some("nearly-full"));
  });

  it("breaks ties by the oldest account, then by id", () => {
    const older = new Date("2025-06-01T00:00:00Z");

    const byAge = pickByHeadroom({
      accounts: [account({ id: "a-newer" }), account({ id: "z-older", createdAt: older })],
      now: NOW,
      family: Option.none(),
    });
    const byId = pickByHeadroom({
      accounts: [account({ id: "b" }), account({ id: "a" })],
      now: NOW,
      family: Option.none(),
    });

    expect(pickedId(byAge)).toEqual(Option.some("z-older"));
    expect(pickedId(byId)).toEqual(Option.some("a"));
  });

  it("returns none without accounts", () => {
    expect(pickByHeadroom({ accounts: [], now: NOW, family: Option.none() })).toEqual(
      Option.none(),
    );
  });
});

describe("earliestLimited", () => {
  it("prefers an account without a limit, then the earliest limit", () => {
    const limited = [
      account({ id: "later", limitedUntil: Option.some(LATER) }),
      account({ id: "sooner", limitedUntil: Option.some(FUTURE) }),
    ];

    const withUnlimited = earliestLimited({
      accounts: [...limited, account({ id: "unlimited" })],
      exclude: HashSet.empty(),
      family: Option.none(),
    });
    const onlyLimited = earliestLimited({
      accounts: limited,
      exclude: HashSet.empty(),
      family: Option.none(),
    });

    expect(pickedId(withUnlimited)).toEqual(Option.some("unlimited"));
    expect(pickedId(onlyLimited)).toEqual(Option.some("sooner"));
  });

  it("orders by the later of the account limit and the requested family's limit", () => {
    const halfPast = new Date("2026-09-30T13:30:00Z");
    const accounts = [
      account({
        id: "family-blocked-longer",
        limitedUntil: Option.some(FUTURE),
        scoped: [fableLimit({ limitedUntil: Option.some(LATER) })],
      }),
      account({ id: "account-blocked", limitedUntil: Option.some(halfPast) }),
    ];
    const earliestFor = (family: Option.Option<string>) =>
      pickedId(earliestLimited({ accounts, exclude: HashSet.empty(), family }));

    expect(earliestFor(FABLE)).toEqual(Option.some("account-blocked"));
    expect(earliestFor(Option.none())).toEqual(Option.some("family-blocked-longer"));
  });

  it("orders a full account by the reset of its full window", () => {
    const picked = earliestLimited({
      accounts: [
        account({ id: "weekly-full", weekly: usage(100, LATER) }),
        account({ id: "limited-sooner", limitedUntil: Option.some(FUTURE) }),
      ],
      exclude: HashSet.empty(),
      family: Option.none(),
    });

    expect(pickedId(picked)).toEqual(Option.some("limited-sooner"));
  });

  it("skips excluded and refresh-failed accounts", () => {
    const picked = earliestLimited({
      accounts: [
        account({ id: "excluded", limitedUntil: Option.some(PAST) }),
        account({
          id: "refresh-failed",
          limitedUntil: Option.some(NOW),
          refreshFailedAt: Option.some(PAST),
        }),
        account({ id: "later", limitedUntil: Option.some(LATER) }),
      ],
      exclude: HashSet.make("excluded"),
      family: Option.none(),
    });

    expect(pickedId(picked)).toEqual(Option.some("later"));
  });

  it("returns none when every account is excluded", () => {
    const picked = earliestLimited({
      accounts: [account({ id: "only" })],
      exclude: HashSet.make("only"),
      family: Option.none(),
    });

    expect(picked).toEqual(Option.none());
  });
});

describe("blockedUntil", () => {
  it("takes the latest of the account limit, the family limit and full windows", () => {
    const blocked = account({
      limitedUntil: Option.some(PAST),
      weekly: usage(100, FUTURE),
      scoped: [fableLimit({ usedPercent: Option.some(100), resetsAt: Option.some(LATER) })],
    });

    expect(blockedUntil(blocked, FABLE)).toEqual(Option.some(LATER));
    expect(blockedUntil(blocked, Option.none())).toEqual(Option.some(FUTURE));
  });

  it("ignores a family window below full and windows covered by extra usage", () => {
    const covered = account({
      usingExtraUsage: true,
      weekly: usage(100, LATER),
      scoped: [fableLimit({ usedPercent: Option.some(99), resetsAt: Option.some(LATER) })],
    });

    expect(blockedUntil(covered, FABLE)).toEqual(Option.none());
  });
});
