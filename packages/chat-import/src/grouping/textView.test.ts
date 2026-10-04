import type { ChannelFeatures, NeighborLists } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { Array, Option } from "effect";
import { GROUPING_NEIGHBORS } from "./constants.ts";
import {
  blendedTextNeighbors,
  cosineNeighbors,
  embeddingText,
  STOPWORDS,
  tfidfNeighbors,
} from "./textView.ts";

interface FeatureFields {
  readonly name: string;
  readonly tokens?: ReadonlyArray<string>;
  readonly topic?: string;
  readonly purpose?: string;
  readonly members?: ReadonlyArray<string>;
}

const feature = (index: number, fields: FeatureFields): ChannelFeatures => ({
  index,
  channel: {
    sourceChannelId: `C${index}`,
    name: fields.name,
    topic: fields.topic ?? "",
    purpose: fields.purpose ?? "",
    memberCount: fields.members?.length ?? 0,
    activeDaysInWindow: 5,
    isArchived: false,
    isPrivate: false,
    isGeneral: false,
    memberSourceIds: fields.members ?? [],
    sourceCreatedAtMs: null,
    newestMessageAtMs: null,
    recentMessageCount: 10,
    sampledMessageCount: null,
    botMessageCount: null,
    humanAuthorCount: null,
    botNames: [],
    activityCoveredSinceMs: null,
    membersUnknown: false,
    kind: "text",
    categoryName: null,
  },
  prefix: Option.none(),
  tokens: fields.tokens ?? fields.name.split("-"),
  humanMembers: fields.members ?? [],
  role: "graph",
  skipReason: Option.none(),
  ephemeralToken: Option.none(),
  live: true,
  activitySignal: "active",
});

const neighborIndexes = (lists: NeighborLists, index: number) =>
  Array.map(lists[index], (neighbor) => neighbor.index);

const LCG_MULTIPLIER = 1_664_525;

const LCG_INCREMENT = 1_013_904_223;

const LCG_MODULUS = 4_294_967_296;

const seededRandom = (seed: number) => {
  const state = [seed];

  return () => {
    state[0] = (state[0] * LCG_MULTIPLIER + LCG_INCREMENT) % LCG_MODULUS;

    return state[0] / LCG_MODULUS;
  };
};

describe("embeddingText", () => {
  it("joins tokens, topic and purpose with collapsed whitespace", () => {
    const text = embeddingText(
      feature(0, {
        name: "team-payments",
        tokens: ["payments", "api"],
        topic: "  Card   payments\n\tincidents ",
        purpose: "Owned by the payments squad",
      }),
    );

    expect(text).toBe("payments api. Card payments incidents. Owned by the payments squad");
  });

  it("omits empty parts", () => {
    expect(embeddingText(feature(0, { name: "ops", tokens: ["ops"], purpose: "On call" }))).toBe(
      "ops. On call",
    );
    expect(embeddingText(feature(0, { name: "ops", tokens: ["ops"], topic: "  \n " }))).toBe("ops");
  });

  it("falls back to the channel name without tokens", () => {
    expect(embeddingText(feature(0, { name: "x1", tokens: [], topic: "Launch room" }))).toBe(
      "x1. Launch room",
    );
  });

  it("caps the text at 512 characters", () => {
    const text = embeddingText(feature(0, { name: "ops", purpose: "word ".repeat(300) }));

    expect(text.length).toBeLessThanOrEqual(512);
    expect(text.startsWith("ops. word word")).toBe(true);
  });
});

describe("cosineNeighbors", () => {
  const vectors = [
    [1, 0, 0, 0, 0, 0],
    [2, 0, 0, 0, 0, 0],
    [1, 1, 0, 0, 0, 0],
    [-1, 0, 0, 0, 0, 0],
    [0, 0, 1, 0, 0, 0],
    [3, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0],
  ];
  const indexes = [0, 2, 3, 5, 6, 8, 9];

  it("keeps the strongest positive neighbors ordered by weight then index", () => {
    const lists = cosineNeighbors({ size: 10, indexes, vectors, k: 2 });

    expect(lists).toHaveLength(10);
    expect(lists[0]).toStrictEqual([
      { index: 2, weight: 1 },
      { index: 8, weight: 1 },
    ]);
    expect(neighborIndexes(lists, 3)).toStrictEqual([0, 2]);
    expect(lists[3][0].weight).toBeCloseTo(Math.SQRT1_2);
    expect(lists[5]).toStrictEqual([]);
  });

  it("gives unindexed and zero vectors no neighbors", () => {
    const lists = cosineNeighbors({ size: 10, indexes, vectors, k: 5 });

    expect(lists[1]).toStrictEqual([]);
    expect(lists[4]).toStrictEqual([]);
    expect(lists[7]).toStrictEqual([]);
    expect(lists[9]).toStrictEqual([]);
    expect(lists.flat().some((neighbor) => neighbor.index === 9)).toBe(false);
  });

  it("clamps weights into the unit interval", () => {
    const lists = cosineNeighbors({
      size: 2,
      indexes: [0, 1],
      vectors: [
        [0.1, 0.2, 0.3],
        [0.1, 0.2, 0.3],
      ],
      k: 1,
    });

    expect(lists[0][0].weight).toBeLessThanOrEqual(1);
    expect(lists[0][0].weight).toBeCloseTo(1);
  });

  it("is deterministic across runs and input order", () => {
    const first = cosineNeighbors({ size: 10, indexes, vectors, k: 3 });
    const permuted = cosineNeighbors({
      size: 10,
      indexes: Array.reverse(indexes),
      vectors: Array.reverse(vectors),
      k: 3,
    });

    expect(cosineNeighbors({ size: 10, indexes, vectors, k: 3 })).toStrictEqual(first);
    expect(permuted).toStrictEqual(first);
  });

  it("ranks 2,000 channels of 512 dimensions within 1.5 seconds", () => {
    const random = seededRandom(42);
    const randomVectors = Array.makeBy(2000, () => Array.makeBy(512, () => random() - 0.5));
    const randomIndexes = Array.makeBy(2000, (index) => index);

    const startedAt = performance.now();
    const lists = cosineNeighbors({
      size: 2000,
      indexes: randomIndexes,
      vectors: randomVectors,
      k: GROUPING_NEIGHBORS,
    });
    const elapsed = performance.now() - startedAt;

    expect(elapsed).toBeLessThan(1500);
    expect(lists.every((list) => list.length === GROUPING_NEIGHBORS)).toBe(true);
  });
});

describe("tfidfNeighbors", () => {
  const nameClusters = [
    feature(0, { name: "payments-api", members: ["u1", "u2"] }),
    feature(1, { name: "payments-billing", members: ["u3", "u4"] }),
    feature(2, { name: "payments-invoices", members: ["u5", "u6"] }),
    feature(3, { name: "design-brand", members: ["u7", "u8"] }),
    feature(4, { name: "design-figma", members: ["u9", "u10"] }),
    feature(5, { name: "design-icons", members: ["u11", "u12"] }),
  ];
  const allIndexes = Array.map(nameClusters, ({ index }) => index);

  it("links channels that share name tokens", () => {
    const lists = tfidfNeighbors({ size: 6, indexes: allIndexes, features: nameClusters, k: 5 });

    expect(neighborIndexes(lists, 0)).toStrictEqual([1, 2]);
    expect(neighborIndexes(lists, 1)).toStrictEqual([0, 2]);
    expect(neighborIndexes(lists, 3)).toStrictEqual([4, 5]);
    expect(neighborIndexes(lists, 5)).toStrictEqual([3, 4]);
  });

  it("only considers indexed channels", () => {
    const lists = tfidfNeighbors({ size: 6, indexes: [0, 1, 3, 4], features: nameClusters, k: 5 });

    expect(neighborIndexes(lists, 0)).toStrictEqual([1]);
    expect(lists[2]).toStrictEqual([]);
    expect(lists[5]).toStrictEqual([]);
  });

  it("reads topic and purpose words but ignores stopwords and single letters", () => {
    const features = [
      feature(0, { name: "atlas", purpose: "All of the things we do here, a b c" }),
      feature(1, { name: "zephyr", purpose: "all of THE stuff we do there: a b c" }),
      feature(2, { name: "orbit", topic: "Kubernetes upgrades" }),
      feature(3, { name: "quasar", purpose: "kubernetes cluster costs" }),
    ];

    const lists = tfidfNeighbors({ size: 4, indexes: [0, 1, 2, 3], features, k: 5 });

    expect(STOPWORDS.has("the")).toBe(true);
    expect(lists[0]).toStrictEqual([]);
    expect(lists[1]).toStrictEqual([]);
    expect(neighborIndexes(lists, 2)).toStrictEqual([3]);
    expect(neighborIndexes(lists, 3)).toStrictEqual([2]);
  });

  it("is deterministic", () => {
    const run = () =>
      tfidfNeighbors({ size: 6, indexes: allIndexes, features: nameClusters, k: 2 });

    expect(run()).toStrictEqual(run());
  });
});

describe("blendedTextNeighbors", () => {
  const unrelated = [
    feature(0, { name: "zebra" }),
    feature(1, { name: "copper" }),
    feature(2, { name: "violin" }),
    feature(3, { name: "glacier" }),
  ];
  const indexes = [0, 1, 2, 3];

  it("ignores the direction every embedding shares", () => {
    const vectors = [
      [10, 1, 0],
      [10, 1, 0.2],
      [10, -1, 0],
      [10, -1, 0.2],
    ];

    const lists = blendedTextNeighbors({ size: 4, indexes, features: unrelated, vectors, k: 3 });

    expect(neighborIndexes(lists, 0)).toStrictEqual([1]);
    expect(neighborIndexes(lists, 2)).toStrictEqual([3]);
    expect(lists[0][0].weight).toBeLessThanOrEqual(0.5);
    expect(lists[0][0].weight).toBeGreaterThan(0.45);
  });

  it("halves lexical similarity when the embeddings carry no signal", () => {
    const named = [
      feature(0, { name: "payments-api" }),
      feature(1, { name: "payments-oncall" }),
      feature(2, { name: "mobile-ios" }),
      feature(3, { name: "mobile-android" }),
    ];
    const vectors = Array.makeBy(4, () => [0.3, 0.4, 0.5]);

    const lexical = tfidfNeighbors({ size: 4, indexes, features: named, k: 3 });
    const blended = blendedTextNeighbors({ size: 4, indexes, features: named, vectors, k: 3 });

    expect(Array.map(blended, (list) => Array.map(list, ({ index }) => index))).toStrictEqual(
      Array.map(lexical, (list) => Array.map(list, ({ index }) => index)),
    );
    Array.forEach(blended, (list, node) =>
      Array.forEach(list, ({ weight }, rank) =>
        expect(weight).toBeCloseTo(lexical[node][rank].weight / 2),
      ),
    );
  });
});
