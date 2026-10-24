import type { ProviderRow } from "$lib/components/ui/settings/parts/agents/providerRow";
import { describe, expect, it } from "vitest";
import {
  accountList,
  filterAccounts,
  matchesAccountQuery,
  nextAccountId,
  orderAccounts,
} from "$lib/components/ui/settings/parts/agents/accountOrder";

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

const ids = (rows: readonly ProviderRow[]) => rows.map((account) => account.id);

const fableLimitedUntil = (until: Date) => ({
  scopedLimits: [
    { family: "fable", label: "Fable", usedPercent: 100, resetsAt: until, limitedUntil: until },
  ],
});

const readyRows = (count: number) =>
  Array.from({ length: count }, (_, index) =>
    row(`ready_${index}`, { weeklyUsedPercent: index * 5 }),
  );

describe("orderAccounts", () => {
  it("puts reconnection first, then limits, then extra usage, then everything else", () => {
    const ordered = orderAccounts(
      [
        row("healthy"),
        row("extra", { usingExtraUsage: true }),
        row("limited", { limitedUntil: at(HOUR) }),
        row("expired", { needsReconnect: true }),
      ],
      NOW,
    );

    expect(ids(ordered)).toStrictEqual(["expired", "limited", "extra", "healthy"]);
  });

  it("lists the limit that lifts soonest first", () => {
    const ordered = orderAccounts(
      [row("later", { limitedUntil: at(3 * HOUR) }), row("sooner", { limitedUntil: at(HOUR) })],
      NOW,
    );

    expect(ids(ordered)).toStrictEqual(["sooner", "later"]);
  });

  it("orders ready accounts by their busiest window, most headroom first", () => {
    const ordered = orderAccounts(
      [
        row("busy", { sessionUsedPercent: 70, weeklyUsedPercent: 10 }),
        row("idle", { sessionUsedPercent: 5, weeklyUsedPercent: 20 }),
        row("middling", { weeklyUsedPercent: 40 }),
      ],
      NOW,
    );

    expect(ids(ordered)).toStrictEqual(["idle", "middling", "busy"]);
  });

  it("counts a window whose reset has passed as empty", () => {
    const ordered = orderAccounts(
      [
        row("fresh", { weeklyUsedPercent: 30 }),
        row("reset", { sessionUsedPercent: 95, sessionResetsAt: at(-1 * MINUTE) }),
      ],
      NOW,
    );

    expect(ids(ordered)).toStrictEqual(["reset", "fresh"]);
  });

  it("treats a lifted limit as ready", () => {
    const ordered = orderAccounts(
      [row("busy", { weeklyUsedPercent: 50 }), row("lifted", { limitedUntil: at(-1 * MINUTE) })],
      NOW,
    );

    expect(ids(ordered)).toStrictEqual(["lifted", "busy"]);
  });

  it("breaks ties by the oldest connection, then by id", () => {
    const ordered = orderAccounts(
      [
        row("b_same_day", { connectedAt: at(-2 * DAY) }),
        row("newest", { connectedAt: at(-1 * DAY) }),
        row("a_same_day", { connectedAt: at(-2 * DAY) }),
        row("undated", { connectedAt: null }),
      ],
      NOW,
    );

    expect(ids(ordered)).toStrictEqual(["a_same_day", "b_same_day", "newest", "undated"]);
  });
});

describe("orderAccounts with model limits", () => {
  it("puts a model limit after account-wide limits and before extra usage", () => {
    const ordered = orderAccounts(
      [
        row("healthy"),
        row("extra", { usingExtraUsage: true }),
        row("fable", fableLimitedUntil(at(DAY))),
        row("limited", { limitedUntil: at(HOUR) }),
      ],
      NOW,
    );

    expect(ids(ordered)).toStrictEqual(["limited", "fable", "extra", "healthy"]);
  });

  it("lists the model limit that lifts soonest first", () => {
    const ordered = orderAccounts(
      [row("later", fableLimitedUntil(at(3 * DAY))), row("sooner", fableLimitedUntil(at(DAY)))],
      NOW,
    );

    expect(ids(ordered)).toStrictEqual(["sooner", "later"]);
  });

  it("orders by the 5-hour and weekly windows only, not a model's own window", () => {
    const ordered = orderAccounts(
      [
        row("busy", { weeklyUsedPercent: 30 }),
        row("fable_heavy", {
          weeklyUsedPercent: 10,
          scopedLimits: [
            {
              family: "fable",
              label: "Fable",
              usedPercent: 95,
              resetsAt: null,
              limitedUntil: null,
            },
          ],
        }),
      ],
      NOW,
    );

    expect(ids(ordered)).toStrictEqual(["fable_heavy", "busy"]);
  });

  it("leads the list with a model-limited account", () => {
    const list = accountList({
      accounts: [
        ...readyRows(6),
        row("fable", { weeklyUsedPercent: 99, ...fableLimitedUntil(at(DAY)) }),
      ],
      now: NOW,
      query: "",
    });

    expect(ids(list.rows).slice(0, 2)).toStrictEqual(["fable", "ready_0"]);
  });
});

describe("nextAccountId", () => {
  it("picks the ready account with the most headroom", () => {
    const rows = [row("busy", { weeklyUsedPercent: 60 }), row("idle", { weeklyUsedPercent: 10 })];

    expect(nextAccountId(rows, NOW)).toBe("idle");
  });

  it("skips accounts that need reconnection or are limited", () => {
    const rows = [
      row("expired", { needsReconnect: true }),
      row("limited", { limitedUntil: at(HOUR) }),
      row("busy", { weeklyUsedPercent: 90 }),
    ];

    expect(nextAccountId(rows, NOW)).toBe("busy");
  });

  it("puts an account on extra usage last, even with more headroom", () => {
    const rows = [
      row("extra", { usingExtraUsage: true, weeklyUsedPercent: 0 }),
      row("busy", { weeklyUsedPercent: 95 }),
    ];

    expect(nextAccountId(rows, NOW)).toBe("busy");
  });

  it("falls back to an account on extra usage when nothing else is ready", () => {
    const rows = [
      row("expired", { needsReconnect: true }),
      row("extra", { usingExtraUsage: true }),
    ];

    expect(nextAccountId(rows, NOW)).toBe("extra");
  });

  it("can still start new chats on a model-limited account, since other models work", () => {
    const rows = [
      row("fable", { weeklyUsedPercent: 10, ...fableLimitedUntil(at(DAY)) }),
      row("busy", { weeklyUsedPercent: 60 }),
    ];

    expect(nextAccountId(rows, NOW)).toBe("fable");
  });

  it("has no next account when none is ready", () => {
    expect(nextAccountId([row("limited", { limitedUntil: at(HOUR) })], NOW)).toBeNull();
  });
});

describe("matchesAccountQuery", () => {
  const account = row("claude_work", {
    accountEmail: "Maya@Reintersect.com",
    organizationName: "Acme Inc",
    planType: "max_20x",
  });

  it.each(["maya", "REINTERSECT", "acme", "max 20x", "  acme  "])("matches %s", (query) => {
    expect(matchesAccountQuery(account, query)).toBe(true);
  });

  it("matches everything when the query is blank", () => {
    expect(matchesAccountQuery(account, "   ")).toBe(true);
  });

  it("does not match text the account does not carry", () => {
    expect(matchesAccountQuery(account, "personal")).toBe(false);
  });
});

describe("accountList", () => {
  it("lists every account, attention first, with no filter at ten or fewer", () => {
    const list = accountList({
      accounts: [...readyRows(9), row("expired", { needsReconnect: true })],
      now: NOW,
      query: "ready_1",
    });

    expect(list.searchable).toBe(false);
    expect(list.rows).toHaveLength(10);
    expect(list.rows[0]?.id).toBe("expired");
  });

  it("offers a filter above ten accounts", () => {
    expect(accountList({ accounts: readyRows(11), now: NOW, query: "" }).searchable).toBe(true);
  });

  it("filters the list by the query once it is searchable", () => {
    const list = accountList({ accounts: readyRows(11), now: NOW, query: "ready_1" });

    expect(ids(list.rows)).toStrictEqual(["ready_1", "ready_10"]);
  });

  it("offers the filter for accounts that need attention too", () => {
    const accounts = Array.from({ length: 11 }, (_, index) =>
      row(`expired_${index}`, { needsReconnect: true }),
    );

    expect(accountList({ accounts, now: NOW, query: "" }).searchable).toBe(true);
  });
});

describe("filterAccounts", () => {
  it("keeps the order it was given", () => {
    const accounts = [row("expired", { needsReconnect: true }), ...readyRows(2)].reverse();

    expect(ids(filterAccounts({ accounts, query: "" }).rows)).toStrictEqual([
      "ready_1",
      "ready_0",
      "expired",
    ]);
  });

  it("filters in the given order once it is searchable", () => {
    const accounts = readyRows(11).reverse();

    expect(ids(filterAccounts({ accounts, query: "ready_1" }).rows)).toStrictEqual([
      "ready_10",
      "ready_1",
    ]);
  });
});
