import type { Hit } from "meilisearch";
import type { PaletteApp } from "./types";
import { describe, expect, it } from "vitest";
import { hitsToResults } from "./hitAdapters";

const TRACKER: PaletteApp = {
  installId: "install-1",
  appId: "app-1",
  name: "Tracker",
  iconAssetId: "asset-icon",
};

const APPS = new Map([[TRACKER.installId, TRACKER]]);

const appHit = (hit: Partial<Hit>): Hit => ({
  id: "object-1",
  appId: "app-1",
  installId: "install-1",
  kind: "ticket",
  externalId: "T-42",
  title: "Ticket 42",
  subtitle: "Billing migration",
  url: "https://tracker.example.com/tickets/42",
  updatedAt: 1_791_200_000,
  _rankingScore: 0.7,
  ...hit,
  _federation: { indexUid: "appObjects", queriesPosition: 0, weightedRankingScore: 0.7 },
});

describe("app object hits", () => {
  it("shows an object from an installed app with its icon and subtitle", () => {
    expect(hitsToResults({ hits: [appHit({})], apps: APPS })).toEqual([
      {
        key: "appObject:object-1",
        kind: "appObject",
        id: "object-1",
        title: "Ticket 42",
        context: "Tracker",
        url: "https://tracker.example.com/tickets/42",
        subtitle: "Billing migration",
        appId: "app-1",
        appName: "Tracker",
        appIconAssetId: "asset-icon",
        meiliScore: 0.7,
        snippet: undefined,
      },
    ]);
  });

  it("highlights a subtitle match and falls back to the cropped body", () => {
    const [subtitleMatch] = hitsToResults({
      hits: [appHit({ _matchesPosition: { subtitle: [{ start: 0, length: 7 }] } })],
      apps: APPS,
    });
    const [bodyMatch] = hitsToResults({
      hits: [
        appHit({
          _matchesPosition: { body: [{ start: 12, length: 8 }] },
          _formatted: { body: "…moves the invoices to the new ledger…" },
        }),
      ],
      apps: APPS,
    });

    expect(subtitleMatch?.snippet).toEqual([
      { text: "Billing", highlighted: true },
      { text: " migration", highlighted: false },
    ]);
    expect(bodyMatch?.snippet).toEqual([
      { text: "…moves the invoices to the new ledger…", highlighted: false },
    ]);
  });

  it("drops objects whose install is not live for this member", () => {
    expect(hitsToResults({ hits: [appHit({ installId: "install-gone" })], apps: APPS })).toEqual(
      [],
    );
    expect(hitsToResults({ hits: [appHit({})] })).toEqual([]);
  });
});
