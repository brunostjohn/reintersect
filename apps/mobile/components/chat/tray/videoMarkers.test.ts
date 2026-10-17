/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import type { VideoMarker } from "./videoMarkers";
import { clusterMarkers } from "./videoMarkers";

const marker = (id: string, emoji: string, timeMs: number, own = false): VideoMarker => ({
  id,
  emoji,
  timeMs,
  own,
});

describe("clusterMarkers", () => {
  it("returns nothing until the duration and track width are known", () => {
    const markers = [marker("a", "👍", 1000)];

    expect(clusterMarkers({ markers, durationMs: 0, trackWidthPx: 300 })).toEqual([]);
    expect(clusterMarkers({ markers, durationMs: 60_000, trackWidthPx: 0 })).toEqual([]);
  });

  it("groups reactions that land in the same slot and keeps distant ones apart", () => {
    const clusters = clusterMarkers({
      markers: [marker("a", "👍", 10_000), marker("b", "👍", 11_000), marker("c", "🎉", 50_000)],
      durationMs: 60_000,
      trackWidthPx: 300,
    });

    expect(clusters).toHaveLength(2);
    expect(clusters[0]).toMatchObject({ timeMs: 10_500, startMs: 0, endMs: 12_000 });
    expect(clusters[0]?.stacked.map((row) => [row.emoji, row.items.length])).toEqual([["👍", 2]]);
    expect(clusters[1]?.stacked.map((row) => row.emoji)).toEqual(["🎉"]);
  });

  it("keeps markers a half slot away from the track edges", () => {
    const [first, last] = clusterMarkers({
      markers: [marker("a", "👍", 0), marker("b", "👍", 60_000)],
      durationMs: 60_000,
      trackWidthPx: 300,
    });

    expect(first?.leftPct).toBe(10);
    expect(last?.leftPct).toBe(90);
  });

  it("orders emoji by count, stacks three at most and counts the rest", () => {
    const [cluster] = clusterMarkers({
      markers: [
        marker("a", "😂", 1000),
        marker("b", "👍", 1000),
        marker("c", "👍", 1000),
        marker("d", "🎉", 1000),
        marker("e", "👀", 1000),
      ],
      durationMs: 60_000,
      trackWidthPx: 300,
    });

    expect(cluster?.stacked.map((row) => row.emoji)).toEqual(["👍", "😂"]);
    expect(cluster?.overflow).toBe(2);
  });

  it("flags a cluster that holds one of your reactions", () => {
    const clusters = clusterMarkers({
      markers: [marker("a", "👍", 1000), marker("b", "🎉", 40_000, true)],
      durationMs: 60_000,
      trackWidthPx: 300,
    });

    expect(clusters.map((cluster) => cluster.own)).toEqual([false, true]);
  });
});
