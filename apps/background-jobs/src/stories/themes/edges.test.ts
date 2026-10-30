import type { EdgeSignals, RoomGraph, StoryEdgeUnit } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { Array, HashMap, Option } from "effect";
import {
  STORY_DETECTION_SEMANTIC,
  STORY_SEMANTIC_ROOM_FLOOR_SD,
  STORY_SEMANTIC_ROOM_SPAN_SD,
  storyRoomGraph,
  storyRoomNeighborhoods,
} from "./edges.ts";
import { STORY_EDGE_MIN_WEIGHT } from "./pairEdges.ts";
import { STORY_EMBEDDING_DIMENSIONS } from "./types.ts";

const DAY_MS = 24 * 60 * 60 * 1000;

const BASE = Date.parse("2026-09-01T09:00:00.000Z");

const embeddingAt = (cosine: number) =>
  Array.makeBy(STORY_EMBEDDING_DIMENSIONS, (index) => {
    if (index === 0) return cosine;
    if (index === 1) return Math.sqrt(1 - cosine * cosine);

    return 0;
  });

const vectorOf = (entries: ReadonlyArray<readonly [number, number]>) =>
  Array.makeBy(STORY_EMBEDDING_DIMENSIONS, (index) =>
    Option.getOrElse(
      Option.map(
        Array.findFirst(entries, ([at]) => at === index),
        ([, value]) => value,
      ),
      () => 0,
    ),
  );

const unit = (unitKey: string, overrides: Partial<StoryEdgeUnit> = {}): StoryEdgeUnit => ({
  unitKey,
  embedding: Option.none(),
  participantIds: [],
  entityKeys: [],
  resourceKeys: [],
  startedAt: new Date(BASE),
  lastActivityAt: new Date(BASE + DAY_MS),
  ...overrides,
});

const signals = (overrides: Partial<EdgeSignals>): EdgeSignals => ({
  units: [],
  explicit: [],
  similar: [],
  ...overrides,
});

const filler = (prefix: string, count: number) =>
  Array.makeBy(count, (index) => unit(`${prefix}${String(index).padStart(2, "0")}`));

const weightOf = (graph: RoomGraph, [source, target]: readonly [string, string]) =>
  Array.findFirst(graph.edges, (edge) => edge.source === source && edge.target === target).pipe(
    Option.map((edge) => edge.weight),
  );

describe("storyRoomGraph", () => {
  it("keeps one full-weight edge per explicit pair, smaller key first, inside the room", () => {
    const graph = storyRoomGraph(
      signals({
        units: [unit("conv:b"), unit("call:a"), unit("conv:b")],
        explicit: [
          { kind: "callTopic", source: "conv:b", target: "call:a" },
          { kind: "mention", source: "call:a", target: "conv:b" },
          { kind: "mention", source: "conv:b", target: "conv:b" },
          { kind: "overlap", source: "conv:b", target: "conv:elsewhere" },
        ],
      }),
    );

    expect(graph).toStrictEqual({
      nodes: ["call:a", "conv:b"],
      edges: [{ source: "call:a", target: "conv:b", weight: 1 }],
    });
  });

  it("decays an edge by a quarter only when the active periods are more than 45 days apart", () => {
    const later = (gapDays: number) =>
      unit("conv:b", {
        startedAt: new Date(BASE + DAY_MS + gapDays * DAY_MS),
        lastActivityAt: new Date(BASE + DAY_MS + gapDays * DAY_MS + DAY_MS),
      });

    const graphAt = (gapDays: number) =>
      storyRoomGraph(
        signals({
          units: [unit("conv:a"), later(gapDays)],
          explicit: [{ kind: "mention", source: "conv:a", target: "conv:b" }],
        }),
      );

    expect(weightOf(graphAt(46), ["conv:a", "conv:b"])).toStrictEqual(Option.some(0.75));
    expect(weightOf(graphAt(45), ["conv:a", "conv:b"])).toStrictEqual(Option.some(1));
    expect(weightOf(graphAt(-1), ["conv:a", "conv:b"])).toStrictEqual(Option.some(1));
  });

  it("weights a shared resource at 0.8 and combines several shared resources by noisy-or", () => {
    const graph = storyRoomGraph(
      signals({
        units: [
          unit("conv:a", { resourceKeys: ["linear:ENG-1", "github:pr-7"] }),
          unit("conv:b", { resourceKeys: ["linear:ENG-1", "github:pr-7"] }),
          unit("conv:c", { resourceKeys: ["linear:ENG-1"] }),
        ],
      }),
    );

    expect(weightOf(graph, ["conv:a", "conv:b"]).pipe(Option.getOrThrow)).toBeCloseTo(0.96, 10);
    expect(weightOf(graph, ["conv:a", "conv:c"]).pipe(Option.getOrThrow)).toBeCloseTo(0.8, 10);
  });

  it("down-weights a resource logarithmically once more than 15 units in the room cite it", () => {
    const citing = (count: number) =>
      storyRoomGraph(
        signals({
          units: Array.map(filler("conv:", count), (cited) => ({
            ...cited,
            resourceKeys: ["web:wiki"],
          })),
        }),
      );

    const fifteen = citing(15);
    const thirty = citing(30);

    expect(fifteen.edges).toHaveLength((15 * 14) / 2);
    expect(Array.every(fifteen.edges, ({ weight }) => Math.abs(weight - 0.8) < 1e-12)).toBe(true);
    expect(thirty.edges).toHaveLength((30 * 29) / 2);
    expect(
      Array.every(thirty.edges, ({ weight }) => Math.abs(weight - 0.8 / (1 + Math.log(2))) < 1e-12),
    ).toBe(true);
    expect(citing(60).edges).toStrictEqual([]);
  });

  it("links close embeddings with clip((cos - 0.5) / 0.5) and drops weak ones", () => {
    const graphAt = (cosine: number) =>
      storyRoomGraph(
        signals({
          units: [
            unit("conv:a", { embedding: Option.some(embeddingAt(1)) }),
            unit("conv:b", { embedding: Option.some(embeddingAt(cosine)) }),
          ],
        }),
      );

    expect(weightOf(graphAt(0.9), ["conv:a", "conv:b"]).pipe(Option.getOrThrow)).toBeCloseTo(
      0.8,
      10,
    );
    expect(weightOf(graphAt(0.7), ["conv:a", "conv:b"]).pipe(Option.getOrThrow)).toBeCloseTo(
      0.4,
      10,
    );
    expect(graphAt(0.6).edges).toStrictEqual([]);
  });

  it("takes the larger of the kNN weight and the PostLink similar score", () => {
    const graphWith = (score: number) =>
      storyRoomGraph(
        signals({
          units: [
            unit("conv:a", { embedding: Option.some(embeddingAt(1)) }),
            unit("conv:b", { embedding: Option.some(embeddingAt(0.8)) }),
            unit("conv:c"),
          ],
          similar: [
            { source: "conv:b", target: "conv:a", score },
            { source: "conv:a", target: "conv:b", score: score / 2 },
            { source: "conv:c", target: "conv:a", score: 0.5 },
          ],
        }),
      );

    expect(weightOf(graphWith(0.9), ["conv:a", "conv:b"]).pipe(Option.getOrThrow)).toBeCloseTo(
      0.9,
      10,
    );
    expect(weightOf(graphWith(0.2), ["conv:a", "conv:b"]).pipe(Option.getOrThrow)).toBeCloseTo(
      0.6,
      10,
    );
    expect(weightOf(graphWith(0.9), ["conv:a", "conv:c"])).toStrictEqual(Option.some(0.5));
  });

  it("links a pair that stands out in its room only in detection, for assignment keeps today's bar", () => {
    const room = signals({
      units: [
        unit("conv:a", { embedding: Option.some(vectorOf([[0, 1]])) }),
        unit("conv:b", {
          embedding: Option.some(
            vectorOf([
              [0, 0.5],
              [1, Math.sqrt(0.75)],
            ]),
          ),
        }),
        unit("conv:c", { embedding: Option.some(vectorOf([[2, 1]])) }),
        unit("conv:d", { embedding: Option.some(vectorOf([[3, 1]])) }),
      ],
    });

    const detection = storyRoomGraph(room, STORY_DETECTION_SEMANTIC);

    expect(STORY_DETECTION_SEMANTIC.knnMinCosine).toBe(0.4);
    expect(storyRoomGraph(room).edges).toStrictEqual([]);
    expect(Array.map(detection.edges, ({ source, target }) => [source, target])).toStrictEqual([
      ["conv:a", "conv:b"],
    ]);
    expect(weightOf(detection, ["conv:a", "conv:b"]).pipe(Option.getOrThrow)).toBeCloseTo(
      (Math.sqrt(5) - STORY_SEMANTIC_ROOM_FLOOR_SD) / STORY_SEMANTIC_ROOM_SPAN_SD,
      10,
    );
  });

  it("keeps today's weight in detection where every pair in the room is alike", () => {
    const alike = (index: number) =>
      vectorOf([
        [0, Math.sqrt(0.7)],
        [index + 1, Math.sqrt(0.3)],
      ]);
    const room = signals({
      units: Array.makeBy(4, (index) =>
        unit(`conv:${index}`, { embedding: Option.some(alike(index)) }),
      ),
    });

    const detection = storyRoomGraph(room, STORY_DETECTION_SEMANTIC);

    expect(detection).toStrictEqual(storyRoomGraph(room));
    expect(detection.edges).toHaveLength(6);
    expect(weightOf(detection, ["conv:0", "conv:1"]).pipe(Option.getOrThrow)).toBeCloseTo(0.4, 10);
  });

  it("scores shared entities by IDF-weighted Jaccard and ignores ones on more than 20% of units", () => {
    const graph = storyRoomGraph(
      signals({
        units: [
          unit("conv:a", { entityKeys: ["project:atlas", "system:billing"] }),
          unit("conv:b", { entityKeys: ["project:atlas", "system:billing"] }),
          unit("conv:c", { entityKeys: ["product:core"] }),
          unit("conv:d", { entityKeys: ["product:core"] }),
          unit("conv:e", { entityKeys: ["product:core"] }),
          ...filler("conv:z", 5),
        ],
      }),
    );

    expect(weightOf(graph, ["conv:a", "conv:b"]).pipe(Option.getOrThrow)).toBeCloseTo(0.6, 10);
    expect(graph.edges).toHaveLength(1);
  });

  it("still links two units sharing an entity in a room under 10 units", () => {
    const graph = storyRoomGraph(
      signals({
        units: [
          unit("dm:a", { entityKeys: ["project:atlas"] }),
          unit("dm:b", { entityKeys: ["project:atlas"] }),
          unit("dm:c", { entityKeys: ["product:core"] }),
          unit("dm:d", { entityKeys: ["product:core"] }),
          unit("dm:e", { entityKeys: ["product:core"] }),
        ],
      }),
    );

    expect(graph.edges).toStrictEqual([
      { source: "dm:a", target: "dm:b", weight: expect.closeTo(0.6, 10) },
    ]);
  });

  it("keeps the 20% rule in larger rooms, so a common entity still makes no edges", () => {
    const atlas = Array.map(filler("conv:a", 6), (tagged) => ({
      ...tagged,
      entityKeys: ["project:atlas"],
    }));
    const core = Array.map(filler("conv:c", 7), (tagged) => ({
      ...tagged,
      entityKeys: ["product:core"],
    }));

    const graph = storyRoomGraph(signals({ units: [...atlas, ...core, ...filler("conv:z", 17)] }));

    expect(graph.nodes).toHaveLength(30);
    expect(graph.edges).toHaveLength((6 * 5) / 2);
    expect(
      Array.every(
        graph.edges,
        ({ source, target, weight }) =>
          source.startsWith("conv:a") &&
          target.startsWith("conv:a") &&
          Math.abs(weight - 0.6) < 1e-12,
      ),
    ).toBe(true);
  });

  it("adds participants only alongside an entity edge or semantic weight of at least 0.45", () => {
    const team = ["member-1", "member-2"];
    const lowerIdf = Math.log(10 / 2);
    const entityWeight = 0.6 * (lowerIdf / (lowerIdf + Math.log(10)));

    const entityRoom = storyRoomGraph(
      signals({
        units: [
          unit("conv:a", { participantIds: team, entityKeys: ["project:atlas", "repository:web"] }),
          unit("conv:b", { participantIds: team, entityKeys: ["project:atlas"] }),
          unit("conv:c", { participantIds: team }),
          ...filler("conv:z", 7),
        ],
      }),
    );
    const semanticRoom = (cosine: number) =>
      storyRoomGraph(
        signals({
          units: [
            unit("conv:a", { participantIds: team, embedding: Option.some(embeddingAt(1)) }),
            unit("conv:b", { participantIds: team, embedding: Option.some(embeddingAt(cosine)) }),
          ],
        }),
      );

    expect(entityWeight).toBeLessThan(STORY_EDGE_MIN_WEIGHT);
    expect(weightOf(entityRoom, ["conv:a", "conv:b"]).pipe(Option.getOrThrow)).toBeCloseTo(
      1 - (1 - entityWeight) * 0.85,
      10,
    );
    expect(weightOf(entityRoom, ["conv:a", "conv:c"])).toStrictEqual(Option.none());
    expect(weightOf(semanticRoom(0.7), ["conv:a", "conv:b"]).pipe(Option.getOrThrow)).toBeCloseTo(
      0.4,
      10,
    );
    expect(weightOf(semanticRoom(0.75), ["conv:a", "conv:b"]).pipe(Option.getOrThrow)).toBeCloseTo(
      1 - 0.5 * 0.85,
      10,
    );
  });

  it("builds the same graph whatever order the signals arrive in", () => {
    const units = [
      unit("conv:c", { resourceKeys: ["linear:ENG-2"], embedding: Option.some(embeddingAt(0.95)) }),
      unit("conv:a", { resourceKeys: ["linear:ENG-2"], embedding: Option.some(embeddingAt(1)) }),
      unit("agent:b", { embedding: Option.some(embeddingAt(0.9)) }),
    ];
    const explicit = [{ kind: "initiatedFrom" as const, source: "agent:b", target: "conv:a" }];

    const forward = storyRoomGraph(signals({ units, explicit }));
    const backward = storyRoomGraph(signals({ units: Array.reverse(units), explicit }));

    expect(backward).toStrictEqual(forward);
    expect(Array.map(forward.edges, ({ source, target }) => [source, target])).toStrictEqual([
      ["agent:b", "conv:a"],
      ["agent:b", "conv:c"],
      ["conv:a", "conv:c"],
    ]);
  });
});

describe("storyRoomNeighborhoods", () => {
  const gradient = signals({
    units: Array.makeBy(12, (index) =>
      unit(`conv:${String(index).padStart(2, "0")}`, {
        embedding: Option.some(embeddingAt(Math.cos((index * 5 * Math.PI) / 180))),
      }),
    ),
    explicit: [{ kind: "mention", source: "conv:00", target: "conv:11" }],
  });

  it("keeps storyRoomGraph's graph while looking past its 8 neighbours", () => {
    const { graph, nearest } = storyRoomNeighborhoods({
      signals: gradient,
      semantic: STORY_DETECTION_SEMANTIC,
      nearestCount: 10,
    });

    expect(graph).toStrictEqual(storyRoomGraph(gradient, STORY_DETECTION_SEMANTIC));
    expect(
      Array.map(
        Option.getOrElse(HashMap.get(nearest, "conv:00"), () => []),
        ({ unitKey }) => unitKey,
      ),
    ).toStrictEqual(Array.makeBy(10, (index) => `conv:${String(index + 1).padStart(2, "0")}`));
  });

  it("weights a near neighbour the edge floor drops and leaves out one under the kNN floor", () => {
    const { graph, nearest } = storyRoomNeighborhoods({
      signals: signals({
        units: [
          unit("conv:a", { embedding: Option.some(embeddingAt(1)) }),
          unit("conv:b", { embedding: Option.some(embeddingAt(0.6)) }),
          unit("conv:c", { embedding: Option.some(embeddingAt(0.3)) }),
        ],
      }),
      semantic: STORY_DETECTION_SEMANTIC,
      nearestCount: 10,
    });
    const nearestToA = Option.getOrElse(HashMap.get(nearest, "conv:a"), () => []);

    expect(weightOf(graph, ["conv:a", "conv:b"])).toStrictEqual(Option.none());
    expect(Array.map(nearestToA, ({ unitKey }) => unitKey)).toStrictEqual(["conv:b"]);
    expect(nearestToA[0]?.weight).toBeCloseTo(0.2, 10);
  });
});
