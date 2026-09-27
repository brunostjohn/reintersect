import type { VideoMarker } from "./types.ts";
import { describe, expect, it } from "vitest";
import { clusterMarkers } from "./clusterMarkers.ts";

interface MarkerOverrides {
  emoji?: string;
  own?: boolean;
}

const marker = (id: string, timeMs: number, overrides: MarkerOverrides = {}): VideoMarker => ({
  id,
  emoji: overrides.emoji ?? "❤️",
  timeMs,
  actorName: `Person ${id}`,
  actorImage: null,
  own: overrides.own ?? false,
});

const DURATION_MS = 120_000;
const TRACK_WIDTH_PX = 720;

describe("clusterMarkers", () => {
  it("returns nothing for no markers", () => {
    expect(
      clusterMarkers({ markers: [], durationMs: DURATION_MS, trackWidthPx: TRACK_WIDTH_PX }),
    ).toEqual([]);
  });

  it("returns nothing when the duration or track width is not positive", () => {
    const markers = [marker("a", 1000)];

    expect(clusterMarkers({ markers, durationMs: 0, trackWidthPx: TRACK_WIDTH_PX })).toEqual([]);
    expect(clusterMarkers({ markers, durationMs: DURATION_MS, trackWidthPx: 0 })).toEqual([]);
  });

  it("sizes periods from the track width", () => {
    const [cluster] = clusterMarkers({
      markers: [marker("a", 17_000)],
      durationMs: DURATION_MS,
      trackWidthPx: TRACK_WIDTH_PX,
    });

    expect(cluster).toMatchObject({ key: "period-1", startMs: 10_000, endMs: 20_000 });
  });

  it("floors the period at one second on a short clip", () => {
    const [cluster] = clusterMarkers({
      markers: [marker("a", 4500)],
      durationMs: 10_000,
      trackWidthPx: TRACK_WIDTH_PX,
    });

    expect(cluster).toMatchObject({ key: "period-4", startMs: 4000, endMs: 5000 });
  });

  it("keeps a single marker inside its own period", () => {
    const only = marker("a", 35_000);
    const clusters = clusterMarkers({
      markers: [only],
      durationMs: DURATION_MS,
      trackWidthPx: TRACK_WIDTH_PX,
    });

    expect(clusters).toMatchObject([
      {
        key: "period-3",
        timeMs: 35_000,
        startMs: 30_000,
        endMs: 40_000,
        items: [only],
        rows: [{ emoji: "❤️", items: [only], own: null }],
      },
    ]);
    expect(clusters[0]?.leftPct).toBeCloseTo((210 / TRACK_WIDTH_PX) * 100);
  });

  it("merges every marker in one period at the mean time, sorted by time then id", () => {
    const markers = [marker("c", 43_000), marker("b", 42_000), marker("a", 43_000)];
    const clusters = clusterMarkers({ markers, durationMs: DURATION_MS, trackWidthPx: 720 });

    expect(clusters).toHaveLength(1);
    expect(clusters[0]?.items.map((item) => item.id)).toEqual(["b", "a", "c"]);
    expect(clusters[0]?.timeMs).toBe(42_667);
    expect(clusters[0]?.leftPct).toBeCloseTo((270 / TRACK_WIDTH_PX) * 100);
  });

  it("splits neighbouring periods without overlap", () => {
    const clusters = clusterMarkers({
      markers: [marker("a", 9999), marker("b", 10_000), marker("c", 30_000)],
      durationMs: DURATION_MS,
      trackWidthPx: TRACK_WIDTH_PX,
    });

    expect(clusters.map((cluster) => cluster.key)).toEqual(["period-0", "period-1", "period-3"]);
    expect(
      clusters.every((cluster, index) => {
        const next = clusters[index + 1];

        return next === undefined || cluster.endMs <= next.startMs;
      }),
    ).toBe(true);
  });

  it("orders rows by count then earliest time and finds the viewer's reaction", () => {
    const own = marker("d", 49_000, { emoji: "👍", own: true });
    const [cluster] = clusterMarkers({
      markers: [
        marker("a", 48_500, { emoji: "🎉" }),
        marker("b", 48_000, { emoji: "👍" }),
        own,
        marker("c", 49_500, { emoji: "😂" }),
      ],
      durationMs: DURATION_MS,
      trackWidthPx: TRACK_WIDTH_PX,
    });

    expect(cluster?.rows.map((row) => row.emoji)).toEqual(["👍", "🎉", "😂"]);
    expect(cluster?.rows.map((row) => row.own)).toEqual([own, null, null]);
  });

  it("folds a narrow remainder into the last period and clamps it to the duration", () => {
    const clusters = clusterMarkers({
      markers: [marker("a", 118_000), marker("b", 125_000)],
      durationMs: 119_000,
      trackWidthPx: TRACK_WIDTH_PX,
    });

    expect(clusters).toHaveLength(1);
    expect(clusters[0]).toMatchObject({ key: "period-10", startMs: 100_000, endMs: 119_000 });
    expect(clusters[0]?.leftPct).toBeCloseTo((690 / TRACK_WIDTH_PX) * 100);
  });

  it("adjacent periods with extreme means never overlap on screen", () => {
    const slotPx = 60;

    const gaps = [480, 720, 1200].flatMap((trackWidthPx) => {
      const [first, second] = clusterMarkers({
        markers: [marker("a", 59_999), marker("b", 60_000)],
        durationMs: DURATION_MS,
        trackWidthPx,
        slotPx,
      });

      return first && second ? [((second.leftPct - first.leftPct) / 100) * trackWidthPx] : [];
    });

    expect(gaps).toHaveLength(3);
    expect(gaps.every((gapPx) => gapPx >= slotPx - 1e-9)).toBe(true);
  });

  it("edge periods stay on the track", () => {
    const clusters = clusterMarkers({
      markers: [marker("a", 0), marker("b", DURATION_MS - 1)],
      durationMs: DURATION_MS,
      trackWidthPx: TRACK_WIDTH_PX,
    });

    expect(clusters.map((cluster) => (cluster.leftPct / 100) * TRACK_WIDTH_PX)).toEqual([
      expect.closeTo(30),
      expect.closeTo(690),
    ]);
  });
});
