import type { ChannelFeatures, GraphEdge } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { Array, Option, Order } from "effect";
import { adjacencyOf } from "./bestFit.ts";
import { type PlacedCircle, uncertainPlacements } from "./flags.ts";
import { tokenizeChannelName } from "./tokens.ts";

interface FeatureFields {
  readonly name?: string;
  readonly humans?: ReadonlyArray<string>;
}

interface Scenario {
  readonly circles: ReadonlyArray<PlacedCircle>;
  readonly general?: ReadonlyArray<ChannelFeatures>;
  readonly edges?: ReadonlyArray<GraphEdge>;
}

const TEAM = ["U1", "U2", "U3", "U4"];

const OUTSIDERS = ["X1", "X2", "X3", "X4"];

const feature = (index: number, fields: FeatureFields = {}): ChannelFeatures => {
  const name = fields.name ?? `channel-${index}`;
  const humans = fields.humans ?? [];

  return {
    index,
    channel: {
      sourceChannelId: `C${index}`,
      name,
      topic: "",
      purpose: "",
      memberCount: humans.length,
      activeDaysInWindow: null,
      isArchived: false,
      isPrivate: false,
      isGeneral: false,
      memberSourceIds: humans,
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
    ...tokenizeChannelName(name),
    humanMembers: humans,
    role: "graph",
    skipReason: Option.none(),
    ephemeralToken: Option.none(),
    live: false,
    activitySignal: "active",
  };
};

const circle = (
  members: ReadonlyArray<ChannelFeatures>,
  folds: ReadonlyArray<ChannelFeatures> = [],
): PlacedCircle => ({ members, folds, vacated: false });

const edge = (source: number, target: number, weight: number): GraphEdge => ({
  source,
  target,
  weight,
});

const crowd = (size: number) => Array.makeBy(size, (index) => `P${index}`);

const team = (start: number) =>
  Array.makeBy(4, (offset) => feature(start + offset, { humans: TEAM }));

const flagsOf = ({ circles, general = [], edges = [] }: Scenario) =>
  Array.sort(
    uncertainPlacements({ adjacency: adjacencyOf({ nodes: [], edges }), circles, general }),
    Order.string,
  );

describe("uncertainPlacements audience rules", () => {
  it("leaves a circle whose channels share their people unflagged", () => {
    expect(flagsOf({ circles: [circle(team(0))] })).toEqual([]);
  });

  it("flags a channel whose people are mostly not the circle's people", () => {
    const stranger = feature(4, { humans: ["U1", ...OUTSIDERS] });

    expect(flagsOf({ circles: [circle([...team(0), stranger])] })).toEqual(["C4"]);
  });

  it("keeps a channel that shares enough of the circle's people", () => {
    const neighbour = feature(4, { humans: ["U1", "U2", "U3", "X1"] });

    expect(flagsOf({ circles: [circle([...team(0), neighbour])] })).toEqual([]);
  });

  it("flags a channel far broader than the circle's typical channel", () => {
    const pairs = Array.makeBy(4, (index) =>
      feature(index, { humans: [`A${index}`, `B${index}`] }),
    );
    const umbrella = feature(4, { humans: crowd(6) });

    expect(flagsOf({ circles: [circle([...pairs, umbrella])] })).toEqual(["C4"]);
  });

  it("judges each circle against its own audience", () => {
    const wide = Array.makeBy(4, (offset) => feature(10 + offset, { humans: crowd(12) }));

    expect(flagsOf({ circles: [circle(team(0)), circle(wide)] })).toEqual([]);
  });

  it("has no audience evidence for channels without known members", () => {
    const unknown = Array.makeBy(3, (index) => feature(index));

    expect(flagsOf({ circles: [circle(unknown)] })).toEqual([]);
    expect(flagsOf({ circles: [circle([...team(0), feature(4)])] })).toEqual([]);
  });

  it("needs a second channel before it can compare audiences", () => {
    expect(flagsOf({ circles: [circle([feature(0, { humans: OUTSIDERS })])] })).toEqual([]);
  });
});

describe("uncertainPlacements vacated circles", () => {
  it("flags every channel left in a circle whose core joined General, but not its folds", () => {
    const fold = feature(9, { name: "launch-zephyr", humans: TEAM });

    expect(
      flagsOf({ circles: [{ ...circle(team(0), [fold]), vacated: true }, circle(team(10))] }),
    ).toEqual(["C0", "C1", "C2", "C3"]);
  });
});

describe("uncertainPlacements fold rules", () => {
  it("flags a fold whose people are not the circle's people", () => {
    const fold = feature(9, { name: "launch-zephyr", humans: ["U1", ...OUTSIDERS] });

    expect(flagsOf({ circles: [circle(team(0), [fold])] })).toEqual(["C9"]);
  });

  it("keeps a fold run by the circle's people", () => {
    const fold = feature(9, { name: "launch-zephyr", humans: ["U1", "U2", "X1"] });

    expect(flagsOf({ circles: [circle(team(0), [fold])] })).toEqual([]);
  });

  it("keeps a fold named like the circle's channels", () => {
    const members = Array.map(team(0), (member, offset) => ({
      ...member,
      tokens: ["payments", `topic${offset}`],
    }));
    const fold = feature(9, { name: "inc-payments-outage", humans: ["U1", ...OUTSIDERS] });

    expect(flagsOf({ circles: [circle(members, [fold])] })).toEqual([]);
  });

  it("does not judge a fold without known members or a circle without an audience", () => {
    const unknownFold = feature(9, { name: "launch-zephyr" });
    const strangers = feature(8, { name: "launch-atlas", humans: OUTSIDERS });

    expect(flagsOf({ circles: [circle(team(0), [unknownFold])] })).toEqual([]);
    expect(flagsOf({ circles: [circle([feature(0), feature(1)], [strangers])] })).toEqual([]);
  });
});

describe("uncertainPlacements rival circles", () => {
  const home = team(0);
  const away = team(10);
  const awayTies = edge(10, 11, 0.9);

  it("flags a channel placed by its text alone once a rival reaches half its pull", () => {
    const circles = [circle([...home, feature(4)]), circle(away)];

    expect(flagsOf({ circles, edges: [edge(4, 0, 0.5), edge(4, 10, 0.3), awayTies] })).toEqual([
      "C4",
    ]);
    expect(flagsOf({ circles, edges: [edge(4, 0, 0.5), edge(4, 10, 0.25), awayTies] })).toEqual([]);
  });

  it("counts General as a rival without reviewing its channels", () => {
    const general = [feature(20), feature(21, { humans: TEAM })];

    expect(
      flagsOf({
        circles: [circle([...home, feature(4)])],
        general,
        edges: [edge(4, 0, 0.5), edge(4, 20, 0.3), edge(20, 0, 0.9)],
      }),
    ).toEqual(["C4"]);
  });

  it("trusts shared people over a rival circle's similarity", () => {
    expect(
      flagsOf({
        circles: [circle(home), circle(away)],
        edges: [edge(0, 1, 0.1), edge(0, 10, 0.9), awayTies],
      }),
    ).toEqual([]);
  });

  it("flags a channel once when several rules agree", () => {
    const vacated = { ...circle([...home, feature(4)]), vacated: true };

    expect(
      flagsOf({
        circles: [vacated, circle(away)],
        edges: [edge(4, 0, 0.1), edge(4, 10, 0.5), awayTies],
      }),
    ).toEqual(["C0", "C1", "C2", "C3", "C4"]);
  });
});
