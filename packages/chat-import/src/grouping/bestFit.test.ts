import type { ChannelFeatures, GraphEdge } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { Array, FastCheck, Option } from "effect";
import { DEFAULT_CIRCLE_EMOJI } from "#proposal/deterministic";
import {
  adjacencyOf,
  type CircleMembers,
  channelBestFit,
  circleAffinity,
  mostSimilarCircle,
  nameSupport,
  nearestCircle,
  ownCircle,
} from "./bestFit.ts";
import { tokenizeChannelName } from "./tokens.ts";

const feature = (index: number, name = ""): ChannelFeatures => {
  const { prefix, tokens } = tokenizeChannelName(name);

  return {
    index,
    channel: {
      sourceChannelId: `C${index}`,
      name,
      topic: "",
      purpose: "",
      memberCount: 0,
      activeDaysInWindow: null,
      isArchived: false,
      isPrivate: false,
      isGeneral: false,
      memberSourceIds: [],
      sourceCreatedAtMs: null,
      newestMessageAtMs: null,
      recentMessageCount: null,
      sampledMessageCount: null,
      botMessageCount: null,
      humanAuthorCount: null,
      botNames: [],
      activityCoveredSinceMs: null,
      membersUnknown: false,
      kind: "text",
      categoryName: null,
    },
    prefix,
    tokens,
    humanMembers: [],
    role: "graph",
    skipReason: Option.none(),
    ephemeralToken: Option.none(),
    live: false,
    activitySignal: "active",
  };
};

const circle = (key: string, members: ReadonlyArray<ChannelFeatures>): CircleMembers => ({
  key,
  members,
});

const edge = (source: number, target: number, weight: number): GraphEdge => ({
  source,
  target,
  weight,
});

const bestFitOf = (
  channel: ChannelFeatures,
  circles: ReadonlyArray<CircleMembers>,
  edges: ReadonlyArray<GraphEdge> = [],
) => {
  const fit = channelBestFit({
    adjacency: adjacencyOf({ nodes: [], edges }),
    circles,
    hasGeneral: false,
  })(channel);

  return fit._tag === "Circle" ? fit.circle.key : fit._tag;
};

describe("adjacencyOf", () => {
  it("links both ends of every usable edge and drops loops and empty weights", () => {
    const adjacency = adjacencyOf({
      nodes: [0, 1, 2],
      edges: [
        edge(0, 1, 0.5),
        edge(1, 1, 0.9),
        edge(1, 2, 0),
        edge(0, 2, Number.NaN),
        edge(2, 0, 0.25),
      ],
    });

    expect(adjacency).toEqual({
      "0": [
        { node: 0, index: 1, weight: 0.5 },
        { node: 0, index: 2, weight: 0.25 },
      ],
      "1": [{ node: 1, index: 0, weight: 0.5 }],
      "2": [{ node: 2, index: 0, weight: 0.25 }],
    });
  });
});

describe("channelBestFit", () => {
  const big = circle("big", [feature(10), feature(11), feature(12)]);

  it("prefers the circle the channel shares the most edge weight with", () => {
    const summed = circle("summed", [feature(1), feature(2)]);
    const single = circle("single", [feature(3)]);

    expect(
      bestFitOf(
        feature(0),
        [big, summed, single],
        [edge(0, 1, 0.3), edge(0, 2, 0.3), edge(0, 3, 0.5), edge(0, 10, 0.1)],
      ),
    ).toBe("summed");
  });

  it("falls back to a shared leading word when no edge reaches a circle", () => {
    const platform = circle("platform", [feature(1, "platform-infra")]);

    expect(bestFitOf(feature(0, "platform-oncall"), [big, platform])).toBe("platform");
  });

  it("falls back to token overlap when no leading word matches", () => {
    const releases = circle("releases", [feature(1, "mobile-release")]);
    const sales = circle("sales", [feature(2, "sales-deals"), feature(3, "sales-leads")]);

    expect(bestFitOf(feature(0, "web-release"), [sales, releases])).toBe("releases");
  });

  it("falls back to the largest circle and then the first key", () => {
    const small = circle("small", [feature(1)]);
    const twin = circle("twin", [feature(13), feature(14), feature(15)]);

    expect(bestFitOf(feature(0, "random"), [small, twin, big])).toBe("big");
  });

  it("is the same whatever order the circles arrive in", () => {
    const circles = [
      circle("a", [feature(1, "eng-api")]),
      circle("b", [feature(2, "eng-web"), feature(3)]),
      circle("c", [feature(4)]),
    ];
    const edges = [edge(0, 3, 0.2), edge(0, 4, 0.2)];
    const channel = feature(0, "eng-api-alerts");

    expect(bestFitOf(channel, [...circles].reverse(), edges)).toBe(
      bestFitOf(channel, circles, edges),
    );
  });

  it.each<[string, boolean, string]>([
    ["General when the workspace has one", true, "General"],
    ["its own circle when there is no General", false, "Own"],
  ])("resolves a workspace without circles to %s", (_, hasGeneral, expected) => {
    const fit = channelBestFit({
      adjacency: adjacencyOf({ nodes: [], edges: [] }),
      circles: [],
      hasGeneral,
    })(feature(0));

    expect(fit._tag).toBe(expected);
  });

  it.prop(
    "always returns one of the circles it was given",
    [
      FastCheck.uniqueArray(FastCheck.constantFrom("a", "b", "c", "d"), { minLength: 1 }),
      FastCheck.array(
        FastCheck.record({
          source: FastCheck.nat(8),
          target: FastCheck.nat(8),
          weight: FastCheck.double({ min: 0, max: 1, noNaN: true }),
        }),
        { maxLength: 20 },
      ),
    ],
    ([keys, edges]) => {
      const circles = Array.map(keys, (key, position) =>
        circle(key, [feature(position + 1, `${key}-team`)]),
      );

      expect(keys).toContain(bestFitOf(feature(0, "a-alerts"), circles, edges));
    },
  );
});

describe("nearestCircle", () => {
  it("returns the circle object it was given", () => {
    const home = { ...circle("home", [feature(1)]), groupIndex: 3 };

    expect(nearestCircle(adjacencyOf({ nodes: [], edges: [] }), [home])(feature(0))).toBe(home);
  });
});

describe("circleAffinity", () => {
  it("sums a channel's edge weights per circle and ignores unplaced neighbours", () => {
    const affinityOf = circleAffinity(
      adjacencyOf({
        nodes: [],
        edges: [edge(0, 1, 0.3), edge(0, 2, 0.25), edge(0, 3, 0.5), edge(0, 9, 0.9)],
      }),
      [circle("a", [feature(1), feature(2)]), circle("b", [feature(3)])],
    );

    expect(Array.fromIterable(affinityOf(feature(0)))).toEqual([
      ["a", 0.55],
      ["b", 0.5],
    ]);
    expect(Array.fromIterable(affinityOf(feature(7)))).toEqual([]);
  });
});

describe("nameSupport", () => {
  const members = [
    feature(1, "payments-standup"),
    feature(2, "payments-help"),
    feature(3, "billing-2"),
    feature(4, "checkout"),
  ];

  it("is the share of channels that share a word with the channel", () => {
    expect(nameSupport(feature(0, "inc-payments-outage"), members)).toBe(0.5);
    expect(nameSupport(feature(0, "launch-zephyr"), members)).toBe(0);
  });

  it("does not count numbers as shared words", () => {
    expect(nameSupport(feature(0, "proj-atlas-2"), members)).toBe(0);
  });

  it("is zero for a circle without channels", () => {
    expect(nameSupport(feature(0, "payments"), [])).toBe(0);
  });
});

describe("mostSimilarCircle", () => {
  const adjacency = (edges: ReadonlyArray<GraphEdge>) => adjacencyOf({ nodes: [], edges });

  it("normalises cross edges by circle size", () => {
    const smallest = circle("smallest", [feature(0)]);
    const crowded = circle(
      "crowded",
      Array.makeBy(9, (index) => feature(index + 10)),
    );
    const close = circle("close", [feature(1)]);

    expect(
      mostSimilarCircle({
        adjacency: adjacency([edge(0, 10, 0.5), edge(0, 11, 0.5), edge(0, 1, 0.5)]),
        circle: smallest,
        others: [crowded, close],
      }).key,
    ).toBe("close");
  });

  it("falls back to name overlap and then the largest circle", () => {
    const smallest = circle("smallest", [feature(0, "proj-apollo")]);
    const named = circle("named", [feature(1, "proj-gemini")]);
    const large = circle("large", [feature(2), feature(3)]);

    expect(
      mostSimilarCircle({ adjacency: adjacency([]), circle: smallest, others: [large, named] }).key,
    ).toBe("named");
    expect(
      mostSimilarCircle({
        adjacency: adjacency([]),
        circle: circle("plain", [feature(4)]),
        others: [named, large],
      }).key,
    ).toBe("large");
  });
});

describe("ownCircle", () => {
  it("names a circle after the channel", () => {
    expect(ownCircle(feature(7, "design"))).toEqual({
      key: "own:C7",
      name: "design",
      emoji: DEFAULT_CIRCLE_EMOJI,
      description: "Built around #design",
      kind: "team",
      communityIds: [],
    });
  });
});
