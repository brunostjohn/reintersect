import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import {
  type CustomEmojiLegendRow,
  collectShortcodes,
  customEmojiLegendCore,
  renderCustomEmojiLegend,
  resolveCustomEmojiLegend,
} from "#emoji/customEmojiLegend";

const row = (overrides: Partial<CustomEmojiLegendRow> & { id: string }): CustomEmojiLegendRow => ({
  name: "shipitnow",
  activeName: null,
  meaning: null,
  caption: null,
  deletedAt: null,
  aliases: [],
  ...overrides,
});

describe("collectShortcodes", () => {
  it("collects lowercased custom names once in first-appearance order", () => {
    expect(
      collectShortcodes(["We :ShipItNow: now :party-parrot:", "again :shipitnow: and :lgtm_team:"]),
    ).toEqual(["shipitnow", "party-parrot", "lgtm_team"]);
  });

  it("drops standard emoji shortcodes", () => {
    expect(collectShortcodes([":tada: :thumbsup: :shipitnow:"])).toEqual(["shipitnow"]);
  });

  it("returns nothing when no shortcode appears", () => {
    expect(collectShortcodes(["no emoji here", "a:b", ":x:"])).toEqual([]);
  });
});

describe("customEmojiLegendCore", () => {
  it("prefers the active name over a removed row with the same name", () => {
    const rows = [
      row({ id: "removed", name: "shipitnow", deletedAt: new Date("2026-01-01"), meaning: "old" }),
      row({ id: "active", name: "shipitnow", activeName: "shipitnow", caption: "a squirrel" }),
    ];

    expect(customEmojiLegendCore({ names: ["shipitnow"], refs: [], rows })).toEqual([
      { name: "shipitnow", meaning: "a squirrel", removed: false },
    ]);
  });

  it("falls back to the most recently removed row", () => {
    const rows = [
      row({ id: "older", deletedAt: new Date("2026-01-01"), meaning: "older meaning" }),
      row({ id: "newer", deletedAt: new Date("2026-03-01"), meaning: "newer meaning" }),
    ];

    expect(customEmojiLegendCore({ names: ["shipitnow"], refs: [], rows })).toEqual([
      { name: "shipitnow", meaning: "newer meaning", removed: true },
    ]);
  });

  it("resolves refs by id under the name written and omits unknown names", () => {
    const rows = [
      row({ id: "a", name: "alpha", activeName: "alpha", meaning: "team word", caption: "c" }),
      row({ id: "b", name: "beta", activeName: "beta" }),
    ];

    expect(
      customEmojiLegendCore({
        names: ["beta", "alpha", "missing"],
        refs: [
          { id: "a", name: "stale-name" },
          { id: "gone", name: "gone" },
        ],
        rows,
      }),
    ).toEqual([
      { name: "stale-name", meaning: "team word", removed: false },
      { name: "beta", meaning: null, removed: false },
      { name: "alpha", meaning: "team word", removed: false },
    ]);
  });

  it("keeps a renamed emoji's meaning on the old name and ignores a newer holder of that name", () => {
    const rows = [
      row({ id: "renamed", name: "shipit", activeName: "shipit", meaning: "ship it now" }),
      row({ id: "newcomer", name: "ship", activeName: "ship", meaning: "a boat" }),
    ];

    expect(
      customEmojiLegendCore({
        names: ["ship"],
        refs: [{ id: "renamed", name: "ship" }],
        rows,
      }),
    ).toEqual([{ name: "ship", meaning: "ship it now", removed: false }]);
  });

  it("resolves an alias to its live emoji under the name written", () => {
    const rows = [
      row({
        id: "live",
        name: "shipit",
        activeName: "shipit",
        meaning: "Shipped and celebrating",
        aliases: [{ name: "ship" }],
      }),
    ];

    expect(customEmojiLegendCore({ names: ["ship"], refs: [], rows })).toEqual([
      { name: "ship", meaning: "Shipped and celebrating", removed: false, aliasOf: "shipit" },
    ]);
  });

  it("prefers an active name over an alias and an alias over a removed row", () => {
    const rows = [
      row({ id: "removed", name: "ship", deletedAt: new Date("2026-01-01"), meaning: "old" }),
      row({
        id: "aliased",
        name: "shipit",
        activeName: "shipit",
        meaning: "via alias",
        aliases: [{ name: "ship" }, { name: "boat" }],
      }),
      row({ id: "named", name: "boat", activeName: "boat", meaning: "a boat" }),
    ];

    expect(customEmojiLegendCore({ names: ["ship", "boat"], refs: [], rows })).toEqual([
      { name: "ship", meaning: "via alias", removed: false, aliasOf: "shipit" },
      { name: "boat", meaning: "a boat", removed: false },
    ]);
  });

  it("ignores aliases on removed rows", () => {
    const rows = [
      row({
        id: "gone",
        name: "shipit",
        deletedAt: new Date("2026-01-01"),
        aliases: [{ name: "ship" }],
      }),
    ];

    expect(customEmojiLegendCore({ names: ["ship"], refs: [], rows })).toEqual([]);
  });
});

describe("resolveCustomEmojiLegend", () => {
  it.effect("does not query when there is nothing to resolve", () => {
    const findMany = vi.fn(() => Effect.succeed([]));

    return Effect.gen(function* () {
      const entries = yield* resolveCustomEmojiLegend({ orgId: "org-1", names: [], refs: [] });

      expect(entries).toEqual([]);
      expect(findMany).not.toHaveBeenCalled();
    }).pipe(Effect.provide(Layer.succeed(PrismaService, { customEmoji: { findMany } } as never)));
  });

  it.effect("queries once within the organization including removed rows", () => {
    const findMany = vi.fn(() =>
      Effect.succeed([row({ id: "a", name: "alpha", activeName: "alpha", meaning: "yes" })]),
    );

    return Effect.gen(function* () {
      const entries = yield* resolveCustomEmojiLegend({
        orgId: "org-1",
        names: ["alpha"],
        refs: [{ id: "b", name: "beta" }],
      });

      expect(entries).toEqual([{ name: "alpha", meaning: "yes", removed: false }]);
      expect(findMany).toHaveBeenCalledTimes(1);
      expect(findMany).toHaveBeenCalledWith({
        where: {
          organizationId: "org-1",
          OR: [
            { id: { in: ["b"] } },
            { activeName: { in: ["alpha"] } },
            { name: { in: ["alpha"] } },
            { aliases: { some: { name: { in: ["alpha"] } } } },
          ],
        },
        select: {
          id: true,
          name: true,
          activeName: true,
          meaning: true,
          caption: true,
          deletedAt: true,
          aliases: { select: { name: true } },
        },
        orderBy: { deletedAt: "desc" },
      });
    }).pipe(Effect.provide(Layer.succeed(PrismaService, { customEmoji: { findMany } } as never)));
  });
});

describe("renderCustomEmojiLegend", () => {
  it("renders nothing for no entries", () => {
    expect(renderCustomEmojiLegend([], { heading: "Custom emoji" })).toBe("");
  });

  it("renders each variant under an optional heading", () => {
    const entries = [
      { name: "alpha", meaning: "ship it", removed: false },
      { name: "beta", meaning: null, removed: false },
      { name: "gamma", meaning: "retired joke", removed: true },
      { name: "delta", meaning: null, removed: true },
    ];

    expect(renderCustomEmojiLegend(entries, { heading: "Custom emoji:" })).toBe(
      [
        "Custom emoji:",
        ":alpha: - ship it (custom emoji)",
        ":beta: - meaning not described (custom emoji)",
        ":gamma: - retired joke (removed custom emoji)",
        ":delta: - meaning not described (removed custom emoji)",
      ].join("\n"),
    );
    expect(renderCustomEmojiLegend(entries.slice(0, 1))).toBe(":alpha: - ship it (custom emoji)");
  });

  it("names the canonical shortcode after an alias", () => {
    expect(
      renderCustomEmojiLegend([
        { name: "ship", meaning: "Shipped and celebrating", removed: false, aliasOf: "shipit" },
      ]),
    ).toBe(":ship: (alias of :shipit:) - Shipped and celebrating (custom emoji)");
  });
});
