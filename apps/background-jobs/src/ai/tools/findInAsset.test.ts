import { describe, expect, it } from "@effect/vitest";
import { MeilisearchService } from "@reintersect/effect/services";
import { EMBEDDER_NAME_BY_INDEX } from "@reintersect/effect/types";
import { Effect, Layer } from "effect";
import {
  type AccessibleAssetRow,
  ASSET_CALLER,
  accessibleAssetLayer,
} from "#testFixtures/accessibleAsset";
import { FindInAssetLive } from "./findInAsset";

const report = {
  id: "asset-report",
  fileName: "report.pdf",
  mimeType: "application/pdf",
  fileSize: 3,
  memberId: ASSET_CALLER.memberId,
  parts: [
    { kind: "Page" as const, index: 0, label: "1", text: "Introduction and scope." },
    {
      kind: "Page" as const,
      index: 1,
      label: "2",
      text: `${"a".repeat(200)} Revenue grew 40% in Q3 ${"b".repeat(200)}`,
    },
    { kind: "Page" as const, index: 2, label: "3", text: "Appendix: revenue tables." },
  ],
};

const fixture = (
  hits: ReadonlyArray<Record<string, unknown>>,
  files: ReadonlyArray<AccessibleAssetRow> = [report],
) => {
  const queries: Array<Record<string, unknown>> = [];
  const assets = accessibleAssetLayer({ files });
  const multiSearch = ({
    queries: sent,
  }: {
    readonly queries: ReadonlyArray<Record<string, unknown>>;
  }) =>
    Effect.sync(() => {
      queries.push(...sent);

      return { results: [{ hits }] };
    });

  return {
    layer: Layer.merge(assets.layer, Layer.succeed(MeilisearchService, { multiSearch } as never)),
    queries,
  };
};

describe("FindInAsset", () => {
  it.effect("maps hybrid index hits to places with cropped excerpts", () => {
    const test = fixture([
      {
        kind: "page",
        number: 2,
        label: "2",
        text: "Revenue grew 40% in Q3 and more",
        _formatted: { text: "…Revenue grew 40% in Q3…" },
      },
    ]);

    return Effect.gen(function* () {
      const result = yield* FindInAssetLive({ assetId: report.id, query: "revenue growth" });

      expect(result).toStrictEqual({
        fileName: "report.pdf",
        results: [{ kind: "page", number: 2, label: "2", excerpt: "…Revenue grew 40% in Q3…" }],
      });
      expect(test.queries).toStrictEqual([
        {
          indexUid: "assetParts",
          q: "revenue growth",
          filter: 'fileUploadId = "asset-report"',
          limit: 5,
          hybrid: { embedder: EMBEDDER_NAME_BY_INDEX.assetParts, semanticRatio: 0.5 },
          rankingScoreThreshold: 0.3,
          attributesToRetrieve: ["kind", "number", "label", "text", "startMs"],
          attributesToCrop: ["text"],
          cropLength: 60,
        },
      ]);
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("returns a video transcript moment with its start time from the index", () => {
    const test = fixture([
      {
        kind: "segment",
        number: 3,
        label: "2:00",
        startMs: 120_000,
        text: "[2:00] The pricing tiers change next quarter.",
        _formatted: { text: "…pricing tiers change…" },
      },
    ]);

    return Effect.gen(function* () {
      const result = yield* FindInAssetLive({ assetId: report.id, query: "pricing" });

      expect(result.results).toStrictEqual([
        {
          kind: "segment",
          number: 3,
          label: "2:00",
          excerpt: "…pricing tiers change…",
          startMs: 120_000,
        },
      ]);
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("reads a stored transcript moment's start time from its meta", () => {
    const demo = {
      ...report,
      id: "asset-demo",
      fileName: "demo.mp4",
      mimeType: "video/mp4",
      parts: [
        {
          kind: "Segment" as const,
          index: 0,
          label: "0:00",
          text: "[0:00] Welcome to the demo.",
          meta: { startMs: 0, endMs: 58_000 },
        },
        {
          kind: "Segment" as const,
          index: 1,
          label: "1:00",
          text: "[1:00] Here is the billing page.",
          meta: { startMs: 60_000, endMs: 119_000 },
        },
      ],
    };
    const test = fixture([], [demo]);

    return Effect.gen(function* () {
      const result = yield* FindInAssetLive({ assetId: demo.id, query: "billing" });

      expect(result.results).toStrictEqual([
        {
          kind: "segment",
          number: 2,
          label: "1:00",
          excerpt: "[1:00] Here is the billing page.",
          startMs: 60_000,
        },
      ]);
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("falls back to the stored part text when the index has nothing", () => {
    const test = fixture([]);

    return Effect.gen(function* () {
      const result = yield* FindInAssetLive({ assetId: report.id, query: "REVENUE", limit: 1 });

      expect(result.results).toHaveLength(1);
      expect(result.results[0]).toMatchObject({ kind: "page", number: 2, label: "2" });
      expect(result.results[0]?.excerpt).toBe(
        `…${"a".repeat(149)} Revenue grew 40% in Q3 ${"b".repeat(134)}…`,
      );
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("adds stored matches from parts past the indexed ones", () => {
    const pages = Array.from({ length: 300 }, (_, index) => ({
      kind: "Page" as const,
      index,
      label: String(index + 1),
      text: index === 199 ? "The indemnity cap is two million." : `Contract terms ${index + 1}.`,
    }));
    const contract = { ...report, id: "asset-contract", fileName: "contract.pdf", parts: pages };
    const looseHits = Array.from({ length: 5 }, (_, at) => ({
      kind: "page",
      number: at + 10,
      label: String(at + 10),
      text: "Contract terms.",
      _formatted: { text: "Contract terms." },
    }));
    const test = fixture(looseHits, [contract]);

    return Effect.gen(function* () {
      const result = yield* FindInAssetLive({ assetId: contract.id, query: "indemnity cap" });

      expect(result.results.map(({ number }) => number)).toStrictEqual([10, 11, 12, 13, 200]);
      expect(result.results.at(-1)).toMatchObject({
        kind: "page",
        number: 200,
        excerpt: "The indemnity cap is two million.",
      });
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("keeps one result per part when both searches find it", () => {
    const pages = Array.from({ length: 70 }, (_, index) => ({
      kind: "Page" as const,
      index,
      label: String(index + 1),
      text: index === 64 ? "Revenue grew." : "Filler.",
    }));
    const long = { ...report, id: "asset-long", parts: pages };
    const test = fixture(
      [{ kind: "page", number: 65, label: "65", text: "Revenue grew.", _formatted: { text: "x" } }],
      [long],
    );

    return Effect.gen(function* () {
      const result = yield* FindInAssetLive({ assetId: long.id, query: "revenue" });

      expect(result.results).toStrictEqual([
        { kind: "page", number: 65, label: "65", excerpt: "x" },
      ]);
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("says so when nothing matches anywhere", () => {
    const test = fixture([]);

    return Effect.gen(function* () {
      const result = yield* FindInAssetLive({ assetId: report.id, query: "dividends" });

      expect(result).toStrictEqual({
        fileName: "report.pdf",
        results: [],
        note: "Nothing in this file matched. Try other words, or open its outline with ViewAsset.",
      });
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("reports another member's file as not found without searching it", () => {
    const test = fixture([], [{ ...report, memberId: "member-2" }]);

    return Effect.gen(function* () {
      const error = yield* Effect.flip(FindInAssetLive({ assetId: report.id, query: "revenue" }));

      expect(error._tag).toBe("AssetNotFoundError");
      expect(test.queries).toStrictEqual([]);
    }).pipe(Effect.provide(test.layer));
  });
});
