import type { ChainPart, IndexedChainPart } from "./types";
import { m } from "@reintersect/copy/messages";
import { describe, expect, it } from "vitest";
import { findInAssetFixture, renderAssetPageFixture, viewAssetFixture } from "./assetReadFixtures";
import { assetReadGroupLabel, groupAssetReads } from "./assetReadGroups";
import { groupCodingChainParts } from "./chainGroups";
import { previewOf } from "./chainPreviewFixtures";
import { groupHeadedReasoning } from "./reasoningGroups";

const indexed = (parts: ChainPart[]): IndexedChainPart[] =>
  parts.map((part, partIndex) => ({ part, partIndex }));

const rows = (parts: ChainPart[]) =>
  groupAssetReads(groupHeadedReasoning(groupCodingChainParts(indexed(parts))));

const pages = (from: number, to: number) => ({ kind: "page" as const, from, to });

const moments = (from: number, to: number) => ({ kind: "segment" as const, from, to });

const labelOf = (parts: ChainPart[]) => {
  const [row] = rows(parts);

  if (row?.kind !== "assetReads") throw new Error(`expected an asset read group, got ${row?.kind}`);

  return assetReadGroupLabel(row.parts);
};

describe("groupAssetReads", () => {
  it("merges consecutive reads of the same file into one row", () => {
    const grouped = rows([
      viewAssetFixture({ assetId: "a", range: pages(1, 2) }),
      viewAssetFixture({ assetId: "a", range: pages(3, 3) }),
      renderAssetPageFixture("a", 4),
    ]);

    expect(grouped.map(({ kind }) => kind)).toEqual(["assetReads"]);
    expect(grouped[0]?.partIndex).toBe(0);
  });

  it("splits on a different file and on FindInAsset, and leaves single reads alone", () => {
    const grouped = rows([
      viewAssetFixture({ assetId: "a", range: pages(1, 1) }),
      viewAssetFixture({ assetId: "a", range: pages(2, 2) }),
      viewAssetFixture({ assetId: "b", range: pages(1, 1) }),
      findInAssetFixture("b", "churn"),
      viewAssetFixture({ assetId: "b", range: pages(2, 2) }),
      viewAssetFixture({ assetId: "b", range: pages(3, 3) }),
    ]);

    expect(grouped.map(({ kind, partIndex }) => [kind, partIndex])).toEqual([
      ["assetReads", 0],
      ["part", 2],
      ["part", 3],
      ["assetReads", 4],
    ]);
  });

  it("keeps a failed read out of the group", () => {
    const grouped = rows([
      viewAssetFixture({ assetId: "a", range: pages(1, 1) }),
      viewAssetFixture({ assetId: "a", state: "output-error" }),
      viewAssetFixture({ assetId: "a", range: pages(2, 2) }),
    ]);

    expect(grouped.map(({ kind }) => kind)).toEqual(["part", "part", "part"]);
  });
});

describe("assetReadGroupLabel", () => {
  it("counts distinct pages across ranged reads and rendered pages", () => {
    const label = labelOf([
      viewAssetFixture({ assetId: "a", range: pages(1, 3) }),
      viewAssetFixture({ assetId: "a", range: pages(3, 4) }),
      renderAssetPageFixture("a", 7),
      viewAssetFixture({ assetId: "a", delivery: "outline" }),
    ]);

    expect(label.text).toBe("Viewed 5 pages from sample.pdf.");
    expect(label.counted).toEqual({ before: "Viewed", count: 5, after: "pages from sample.pdf." });
    expect(label.ongoing).toBe(false);
  });

  it("names slides, sheets and sections by their unit, singular included", () => {
    expect(
      labelOf([
        viewAssetFixture({ assetId: "a", range: { kind: "slide", from: 1, to: 2 } }),
        viewAssetFixture({ assetId: "a", range: { kind: "slide", from: 5, to: 5 } }),
      ]).text,
    ).toBe("Viewed 3 slides from sample.pdf.");
    expect(
      labelOf([
        viewAssetFixture({ assetId: "a", range: { kind: "sheet", from: 2, to: 2 } }),
        viewAssetFixture({ assetId: "a", delivery: "outline" }),
      ]).text,
    ).toBe("Viewed 1 sheet from sample.pdf.");
    expect(
      labelOf([
        viewAssetFixture({ assetId: "a", range: { kind: "section", from: 1, to: 1 } }),
        viewAssetFixture({ assetId: "a", range: { kind: "section", from: 2, to: 2 } }),
      ]).text,
    ).toBe("Viewed 2 sections from sample.pdf.");
  });

  it("counts the moments read from a video transcript", () => {
    expect(
      labelOf([
        viewAssetFixture({ assetId: "v", fileName: "standup.mp4", range: moments(1, 2) }),
        viewAssetFixture({ assetId: "v", fileName: "standup.mp4", range: moments(2, 4) }),
      ]).text,
    ).toBe("Viewed 4 moments from standup.mp4.");
    expect(
      labelOf([
        viewAssetFixture({ assetId: "v", fileName: "standup.mp4", range: moments(1, 1) }),
        viewAssetFixture({ assetId: "v", fileName: "standup.mp4", state: "input-available" }),
      ]).text,
    ).toBe("Viewing 1 moment from standup.mp4…");
  });

  it("counts a whole-file read as its page count", () => {
    expect(
      labelOf([
        viewAssetFixture({ assetId: "a", delivery: "native", pageCount: 4 }),
        renderAssetPageFixture("a", 2),
      ]).text,
    ).toBe("Viewed 4 pages from sample.pdf.");
  });

  it("falls back to the file name when kinds mix or nothing is countable", () => {
    expect(
      labelOf([
        viewAssetFixture({ assetId: "a", range: pages(1, 1) }),
        viewAssetFixture({ assetId: "a", range: { kind: "section", from: 1, to: 1 } }),
      ]),
    ).toEqual({ text: "Viewed sample.pdf.", counted: undefined, ongoing: false });
    expect(
      labelOf([
        viewAssetFixture({ assetId: "a", delivery: "outline" }),
        viewAssetFixture({ assetId: "a", delivery: "outline" }),
      ]).text,
    ).toBe("Viewed sample.pdf.");
    expect(
      labelOf([
        viewAssetFixture({ assetId: "a", delivery: "text" }),
        viewAssetFixture({ assetId: "a", delivery: "text" }),
      ]).text,
    ).toBe("Viewed sample.pdf 2 times.");
  });

  it("labels grouped reads whose output lost its fields without throwing", () => {
    const harnessRead = (toolCallId: string) =>
      ({
        type: "tool-ViewAsset",
        toolCallId,
        state: "output-available",
        input: { assetId: "a" },
        output: { result: { fileName: "IMG_5316.png" }, images: [], note: "" },
      }) as unknown as ChainPart;

    expect(labelOf([harnessRead("view-1"), harnessRead("view-2")]).text).toBe(
      "Viewed an attachment.",
    );
  });

  it("shows the ongoing form while the last call is in flight", () => {
    const counting = labelOf([
      viewAssetFixture({ assetId: "a", range: pages(1, 2) }),
      viewAssetFixture({ assetId: "a", state: "input-available" }),
    ]);

    expect(counting.text).toBe("Viewing 2 pages from sample.pdf…");
    expect(counting.counted).toEqual({
      before: "Viewing",
      count: 2,
      after: "pages from sample.pdf…",
    });
    expect(counting.ongoing).toBe(true);
    expect(
      labelOf([
        viewAssetFixture({ assetId: "a", delivery: "outline" }),
        viewAssetFixture({ assetId: "a", state: "input-available" }),
      ]).text,
    ).toBe("Viewing sample.pdf…");
  });
});

const PREVIEW_RUNS: Record<string, ChainPart[]> = {
  "ranged pages and rendered pages": [
    viewAssetFixture({ assetId: "a", range: pages(1, 3) }),
    viewAssetFixture({ assetId: "a", range: pages(3, 4) }),
    renderAssetPageFixture("a", 7),
    viewAssetFixture({ assetId: "a", delivery: "outline" }),
  ],
  "a different file, a search and a failed read": [
    viewAssetFixture({ assetId: "a", range: pages(1, 1) }),
    viewAssetFixture({ assetId: "a", range: pages(2, 2) }),
    viewAssetFixture({ assetId: "b", range: pages(1, 1) }),
    findInAssetFixture("b", "churn"),
    viewAssetFixture({ assetId: "b", state: "output-error" }),
    viewAssetFixture({ assetId: "b", range: pages(2, 2) }),
  ],
  "slides, sheet rows and sections": [
    viewAssetFixture({ assetId: "a", range: { kind: "slide", from: 1, to: 2 } }),
    viewAssetFixture({ assetId: "a", range: { kind: "slide", from: 5, to: 5 } }),
    viewAssetFixture({
      assetId: "b",
      range: { kind: "sheet", from: 2, to: 2, label: "Q3", rows: { from: 1, to: 40 } },
    }),
    viewAssetFixture({ assetId: "b", range: { kind: "sheet", from: 3, to: 3, label: "Q4" } }),
    viewAssetFixture({ assetId: "c", range: { kind: "section", from: 1, to: 1, label: "Intro" } }),
    viewAssetFixture({ assetId: "c", range: { kind: "section", from: 2, to: 2 } }),
  ],
  "video moments and spans": [
    viewAssetFixture({ assetId: "v", fileName: "standup.mp4", range: moments(1, 2) }),
    viewAssetFixture({ assetId: "v", fileName: "standup.mp4", range: moments(2, 4) }),
    viewAssetFixture({
      assetId: "w",
      fileName: "demo.mp4",
      video: { fromMs: 60_000, toMs: 120_000, durationMs: 300_000 },
    }),
    viewAssetFixture({ assetId: "w", fileName: "demo.mp4", video: { fromMs: 0 } }),
  ],
  "whole-file reads and one in flight": [
    viewAssetFixture({ assetId: "a", delivery: "native", pageCount: 4 }),
    renderAssetPageFixture("a", 2),
    viewAssetFixture({ assetId: "b", delivery: "text" }),
    viewAssetFixture({ assetId: "b", delivery: "text" }),
    viewAssetFixture({ assetId: "c", range: pages(1, 2) }),
    viewAssetFixture({ assetId: "c", state: "input-available" }),
  ],
};

const outlineOf = (grouped: ReturnType<typeof rows>) =>
  grouped.map((row) => ({
    kind: row.kind,
    partIndex: row.partIndex,
    label: row.kind === "assetReads" ? assetReadGroupLabel(row.parts) : undefined,
  }));

describe("asset reads from previews", () => {
  it.each(Object.entries(PREVIEW_RUNS))("groups and labels %s like the full parts", (_, run) => {
    const previews = run.map((part, partIndex) => previewOf(part, partIndex));

    expect(outlineOf(rows(previews))).toStrictEqual(outlineOf(rows(run)));
  });
});

describe("asset read group copy", () => {
  it.each([
    [
      m.agents_activity_asset_group_viewed_pages,
      "Viewed 1 page from a.pdf",
      "Viewed 2 pages from a.pdf",
    ],
    [
      m.agents_activity_asset_group_viewing_slides,
      "Viewing 1 slide from a.pdf",
      "Viewing 2 slides from a.pdf",
    ],
    [
      m.agents_activity_asset_group_viewed_sheets,
      "Viewed 1 sheet from a.pdf",
      "Viewed 2 sheets from a.pdf",
    ],
    [
      m.agents_activity_asset_group_viewing_sections,
      "Viewing 1 section from a.pdf",
      "Viewing 2 sections from a.pdf",
    ],
    [
      m.agents_activity_asset_group_viewed_moments,
      "Viewed 1 moment from a.pdf",
      "Viewed 2 moments from a.pdf",
    ],
    [
      m.agents_activity_asset_group_viewing_moments,
      "Viewing 1 moment from a.pdf",
      "Viewing 2 moments from a.pdf",
    ],
    [m.agents_activity_asset_group_viewed_times, "Viewed a.pdf 1 time", "Viewed a.pdf 2 times"],
  ])("pluralises %#", (message, one, other) => {
    expect(message({ count: 1, fileName: "a.pdf" })).toBe(one);
    expect(message({ count: 2, fileName: "a.pdf" })).toBe(other);
  });
});
