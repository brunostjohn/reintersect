import type {
  CandidateStory,
  CascadeEdge,
  CascadeLink,
  CascadeTrigger,
  CascadeUnit,
  RoomVectors,
  StoryStanding,
  UnitMembership,
} from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { memberStoryGate, pairStoryGate, StoryAudience } from "@reintersect/effect/schema";
import { Array, HashMap, HashSet, Option } from "effect";
import { STORY_UNIT_WORKSPACE_ROOM } from "#stories/units/types";
import { decideUnit, mergeWindowSignals, windowSignalsOf } from "./decide.ts";
import { CascadeDecision } from "./types.ts";

const AT = new Date("2026-10-20T09:00:00.000Z");

const UNIT_KEY = "conv:changed";

const direction = (cosine: number) => [cosine, Math.sqrt(1 - cosine * cosine), 0];

const unit = (patch: Partial<CascadeUnit> = {}) =>
  ({
    unitKey: UNIT_KEY,
    kind: "conversation",
    sourceId: "changed",
    gate: Option.none(),
    eligible: true,
    embedding: Option.some([1, 0, 0]),
    startedAt: AT,
    lastActivityAt: AT,
    memberships: [],
    triggers: [],
    ...patch,
  }) satisfies CascadeUnit;

const story = (storyId: string, patch: Partial<CandidateStory> = {}) =>
  ({
    storyId,
    state: "live",
    audience: StoryAudience.Workspace(),
    activeUnitKeys: HashSet.make(`${storyId}:a`, `${storyId}:b`, `${storyId}:c`),
    removedUnitKeys: HashSet.empty(),
    centroid: Option.none(),
    ...patch,
  }) satisfies CandidateStory;

const bigStory = (storyId: string, size: number) =>
  story(storyId, {
    activeUnitKeys: HashSet.fromIterable(Array.makeBy(size, (index) => `${storyId}:${index}`)),
  });

const edge = (unitKey: string, weight: number, link: CascadeLink = "none") =>
  ({ unitKey, weight, link }) satisfies CascadeEdge;

const membership = (storyId: string, standing: StoryStanding, centroidCosine?: number) =>
  ({
    storyId,
    standing,
    centroid: Option.map(Option.fromNullable(centroidCosine), direction),
  }) satisfies UnitMembership;

interface DecideOptions {
  readonly target?: CascadeUnit;
  readonly edges?: ReadonlyArray<CascadeEdge>;
  readonly crossRooms?: HashMap.HashMap<string, RoomVectors>;
  readonly candidates?: ReadonlyArray<CandidateStory>;
  readonly centroidMedians?: HashMap.HashMap<string, number>;
}

const decide = ({
  target = unit(),
  edges = [],
  crossRooms = HashMap.empty(),
  candidates = [],
  centroidMedians = HashMap.empty(),
}: DecideOptions) => decideUnit({ unit: target, edges, crossRooms, candidates, centroidMedians });

const workspaceRoom = (units: ReadonlyArray<readonly [string, number]>) =>
  HashMap.make([
    STORY_UNIT_WORKSPACE_ROOM,
    {
      units: Array.map(units, ([unitKey, cosine]) => ({ unitKey, vector: direction(cosine) })),
      baseline: Option.none(),
    } satisfies RoomVectors,
  ]);

const assignedTo = (decision: CascadeDecision) =>
  CascadeDecision.$is("Assign")(decision)
    ? { storyId: decision.storyId, rule: decision.rule }
    : decision._tag;

const judgedStories = (decision: CascadeDecision) =>
  CascadeDecision.$is("Judge")(decision)
    ? Array.map(decision.candidates, ({ storyId }) => storyId)
    : decision._tag;

const scoreOf = (decision: CascadeDecision) =>
  CascadeDecision.$is("Assign")(decision) || CascadeDecision.$is("Absorb")(decision)
    ? decision.score
    : Number.NaN;

describe("decideUnit", () => {
  describe("ineligible units", () => {
    it("marks a unit with sources gone and signals only its live stories", () => {
      expect(
        decide({
          target: unit({
            eligible: false,
            memberships: [
              membership("live", "live"),
              membership("dismissed", "dismissed"),
              membership("archived", "archived"),
            ],
          }),
        }),
      ).toStrictEqual(CascadeDecision.Gone({ storyIds: ["live"] }));
    });

    it("skips a unit without sources", () => {
      expect(decide({ target: unit({ eligible: false }) })).toStrictEqual(CascadeDecision.Skip());
    });
  });

  describe("assigned units", () => {
    it("keeps the unit where it is even with a structural link elsewhere", () => {
      expect(
        decide({
          target: unit({ memberships: [membership("home", "live", 0.9)] }),
          edges: [edge("other:a", 1, "structural")],
          candidates: [story("home"), story("other")],
        }),
      ).toStrictEqual(CascadeDecision.Keep({ storyIds: ["home"], rejudge: false }));
    });

    it.each([
      { cosine: 0.39, rejudge: true },
      { cosine: 0.4, rejudge: false },
      { cosine: 0.75, rejudge: false },
    ])("flags a re-judge at centroid cosine $cosine: $rejudge", ({ cosine, rejudge }) => {
      expect(
        decide({ target: unit({ memberships: [membership("home", "live", cosine)] }) }),
      ).toStrictEqual(CascadeDecision.Keep({ storyIds: ["home"], rejudge }));
    });

    it("doesn't flag a re-judge without an embedding or a centroid", () => {
      expect(
        decide({
          target: unit({
            embedding: Option.none(),
            memberships: [membership("home", "live", 0.1), membership("bare", "live")],
          }),
        }),
      ).toStrictEqual(CascadeDecision.Keep({ storyIds: ["home", "bare"], rejudge: false }));
    });

    it("keeps an absorbed unit in its dismissed story without signalling it", () => {
      expect(
        decide({
          target: unit({ memberships: [membership("sink", "dismissed", 0.1)] }),
          edges: [edge("live:a", 1, "structural")],
          candidates: [story("live")],
        }),
      ).toStrictEqual(CascadeDecision.Keep({ storyIds: [], rejudge: false }));
    });

    it("treats units held only by merged or archived stories as unassigned", () => {
      expect(
        assignedTo(
          decide({
            target: unit({
              memberships: [membership("merged", "merged"), membership("archived", "archived")],
            }),
            edges: [edge("live:a", 1, "structural")],
            candidates: [story("live")],
          }),
        ),
      ).toStrictEqual({ storyId: "live", rule: "explicit" });
    });
  });

  describe("structural links", () => {
    it("assigns a call topic, agent chat origin or merge into exactly one live story", () => {
      const decision = decide({
        edges: [edge("launch:a", 0.75, "structural"), edge("billing:a", 0.9)],
        candidates: [story("launch"), story("billing")],
      });

      expect(assignedTo(decision)).toStrictEqual({ storyId: "launch", rule: "explicit" });
      expect(scoreOf(decision)).toBe(1);
    });

    it("judges structural links into several live stories, strongest vote first", () => {
      expect(
        judgedStories(
          decide({
            edges: [
              edge("billing:a", 1, "structural"),
              edge("launch:a", 1, "structural"),
              edge("launch:b", 1, "structural"),
            ],
            candidates: [story("launch"), story("billing"), story("office")],
          }),
        ),
      ).toStrictEqual(["launch", "billing"]);
    });

    it("ignores a structural link into a dismissed story", () => {
      expect(
        assignedTo(
          decide({
            edges: [edge("launch:a", 1, "structural"), edge("sink:a", 1, "structural")],
            candidates: [story("launch"), story("sink", { state: "dismissed" })],
          }),
        ),
      ).toStrictEqual({ storyId: "launch", rule: "explicit" });
    });

    it("never assigns into a story the unit was removed from", () => {
      const removed = story("launch", { removedUnitKeys: HashSet.make(UNIT_KEY) });

      expect(
        decide({ edges: [edge("launch:a", 1, "structural")], candidates: [removed] }),
      ).toStrictEqual(CascadeDecision.Pool());
      expect(
        assignedTo(
          decide({
            edges: [edge("launch:a", 1, "structural"), edge("billing:a", 1, "structural")],
            candidates: [removed, story("billing")],
          }),
        ),
      ).toStrictEqual({ storyId: "billing", rule: "explicit" });
    });

    it.each(["merged", "archived"] as const)("never assigns into a %s story", (state) => {
      expect(
        decide({
          edges: [edge("closed:a", 1, "structural")],
          candidates: [story("closed", { state, centroid: Option.some(direction(1)) })],
          centroidMedians: HashMap.make(["closed", 0]),
        }),
      ).toStrictEqual(CascadeDecision.Pool());
    });
  });

  describe("strong links", () => {
    it("sends a lone mention into a big story to the judge instead of assigning it", () => {
      const decision = decide({
        edges: [edge("big:0", 0.75, "strong")],
        candidates: [bigStory("big", 40)],
      });

      expect(judgedStories(decision)).toStrictEqual(["big"]);
      expect(CascadeDecision.$is("Judge")(decision) && decision.candidates[0].score).toBeCloseTo(
        0.5,
      );
    });

    it("counts a mention or overlap pointer as a full-weight neighbour", () => {
      const candidates = [story("launch")];

      expect(
        assignedTo(
          decide({ edges: [edge("launch:a", 0.6, "strong"), edge("launch:b", 0.5)], candidates }),
        ),
      ).toStrictEqual({ storyId: "launch", rule: "similar" });
      expect(
        judgedStories(
          decide({ edges: [edge("launch:a", 0.6), edge("launch:b", 0.5)], candidates }),
        ),
      ).toStrictEqual(["launch"]);
    });
  });

  describe("neighbourhood vote", () => {
    it("assigns a unit whose neighbours are mostly in one story", () => {
      const decision = decide({
        edges: [
          edge("launch:a", 0.8),
          edge("launch:b", 0.7),
          edge("launch:c", 0.6),
          edge("pool:a", 0.4),
        ],
        candidates: [story("launch"), story("billing")],
      });

      expect(assignedTo(decision)).toStrictEqual({ storyId: "launch", rule: "similar" });
      expect(scoreOf(decision)).toBeCloseTo(2.1 / 3.5);
    });

    it("doesn't let one strong neighbour pull a unit into a big story", () => {
      expect(
        decide({
          edges: [edge("big:0", 0.95), ...Array.makeBy(6, (index) => edge(`pool:${index}`, 0.6))],
          candidates: [bigStory("big", 40)],
        }),
      ).toStrictEqual(CascadeDecision.Pool());
    });

    it("follows the neighbourhood, not the big story's one strong neighbour", () => {
      expect(
        assignedTo(
          decide({
            edges: [
              edge("big:0", 0.95),
              ...Array.makeBy(6, (index) => edge(`small:${index}`, 0.6)),
            ],
            candidates: [
              bigStory("big", 40),
              story("small", {
                activeUnitKeys: HashSet.fromIterable(Array.makeBy(6, (index) => `small:${index}`)),
              }),
            ],
          }),
        ),
      ).toStrictEqual({ storyId: "small", rule: "similar" });
    });

    it("gives the same vote however many unrelated units the story holds", () => {
      const edges = [edge("launch:a", 0.9), edge("launch:b", 0.8), edge("pool:a", 0.3)];
      const grown = story("launch", {
        activeUnitKeys: HashSet.union(
          story("launch").activeUnitKeys,
          HashSet.fromIterable(Array.makeBy(200, (index) => `launch:unrelated:${index}`)),
        ),
      });

      expect(decide({ edges, candidates: [grown] })).toStrictEqual(
        decide({ edges, candidates: [story("launch")] }),
      );
      expect(scoreOf(decide({ edges, candidates: [grown] }))).toBeCloseTo(1.7 / 3);
    });

    it("votes with only the 10 closest neighbours", () => {
      expect(
        judgedStories(
          decide({
            edges: [
              ...Array.makeBy(9, (index) => edge(`launch:${index}`, 0.9)),
              ...Array.makeBy(5, (index) => edge(`pool:${index}`, 0.95)),
            ],
            candidates: [bigStory("launch", 9)],
          }),
        ),
      ).toStrictEqual(["launch"]);
    });

    it.each([
      { pooled: 0.4, expected: ["launch"] },
      { pooled: 0.5, expected: "Pool" },
    ])("judges at a vote of 0.2 and pools under it ($pooled)", ({ pooled, expected }) => {
      expect(
        judgedStories(
          decide({
            edges: [edge("launch:a", 0.6), edge("pool:a", 1), edge("pool:b", pooled)],
            candidates: [story("launch")],
          }),
        ),
      ).toStrictEqual(expected);
    });

    it("pools a unit with no candidate stories", () => {
      expect(decide({ edges: [edge("pool:a", 0.9)] })).toStrictEqual(CascadeDecision.Pool());
    });

    it("leaves stories with no evidence off the judge's shortlist", () => {
      expect(
        judgedStories(
          decide({
            edges: [edge("launch:a", 0.6)],
            candidates: [story("billing"), story("launch"), story("office")],
          }),
        ),
      ).toStrictEqual(["launch"]);
    });

    it("judges the top 3 stories by vote, breaking ties on centroid lift", () => {
      expect(
        judgedStories(
          decide({
            edges: [edge("b:a", 0.5), edge("c:a", 0.4)],
            candidates: [
              story("a", { centroid: Option.some(direction(0.6)) }),
              story("b"),
              story("c"),
              story("d", { centroid: Option.some(direction(0.4)) }),
            ],
            centroidMedians: HashMap.make(["a", 0.1], ["d", 0.1]),
          }),
        ),
      ).toStrictEqual(["b", "c", "a"]);
    });

    it("never offers a dismissed story to the judge", () => {
      expect(
        judgedStories(
          decide({
            edges: [
              edge("launch:a", 0.6),
              edge("sink:a", 0.6),
              edge("pool:a", 0.4),
              edge("pool:b", 0.4),
            ],
            candidates: [
              story("launch"),
              story("sink", { state: "dismissed", activeUnitKeys: HashSet.make("sink:a") }),
            ],
          }),
        ),
      ).toStrictEqual(["launch"]);
    });
  });

  describe("runner-up margin", () => {
    const shared = HashSet.make("shared:a", "shared:b", "shared:c");

    it("judges two stories that hold the same neighbours", () => {
      expect(
        judgedStories(
          decide({
            edges: [edge("shared:a", 0.9), edge("shared:b", 0.9), edge("shared:c", 0.9)],
            candidates: [
              story("launch", { activeUnitKeys: shared }),
              story("billing", { activeUnitKeys: shared }),
            ],
          }),
        ),
      ).toStrictEqual(["billing", "launch"]);
    });

    it.each([
      { weight: 0.5, expected: ["launch", "billing"] },
      { weight: 0.3, expected: { storyId: "launch", rule: "similar" } },
    ])("needs a 0.15 lead over the runner-up (billing:b $weight)", ({ weight, expected }) => {
      const decision = decide({
        edges: [edge("shared:a", 1), edge("launch:a", 1), edge("billing:b", weight)],
        candidates: [
          story("launch", { activeUnitKeys: HashSet.make("shared:a", "launch:a") }),
          story("billing", { activeUnitKeys: HashSet.make("shared:a", "billing:b") }),
        ],
      });

      expect(
        CascadeDecision.$is("Judge")(decision) ? judgedStories(decision) : assignedTo(decision),
      ).toStrictEqual(expected);
    });
  });

  describe("centroid lift", () => {
    const edges = [edge("launch:a", 0.8), edge("launch:b", 0.7)];

    it("vetoes a similar assignment when the unit sits below the room's median", () => {
      expect(
        judgedStories(
          decide({
            edges,
            candidates: [story("launch", { centroid: Option.some(direction(0.3)) })],
            centroidMedians: HashMap.make(["launch", 0.5]),
          }),
        ),
      ).toStrictEqual(["launch"]);
    });

    it("assigns when the unit sits at the room's median", () => {
      expect(
        assignedTo(
          decide({
            edges,
            candidates: [story("launch", { centroid: Option.some(direction(0.5)) })],
            centroidMedians: HashMap.make(["launch", 0.5]),
          }),
        ),
      ).toStrictEqual({ storyId: "launch", rule: "similar" });
    });

    it("brings a story to the judge on lift alone, never straight in", () => {
      expect(
        judgedStories(
          decide({
            candidates: [story("launch", { centroid: Option.some(direction(0.9)) })],
            centroidMedians: HashMap.make(["launch", 0.4]),
          }),
        ),
      ).toStrictEqual(["launch"]);
    });

    it.each([
      { cosine: 0.5, median: Option.some(0.4) },
      { cosine: 0.95, median: Option.none<number>() },
    ])("pools a lift under 0.15 or without a room median ($cosine)", ({ cosine, median }) => {
      expect(
        decide({
          candidates: [story("launch", { centroid: Option.some(direction(cosine)) })],
          centroidMedians: Option.match(median, {
            onNone: () => HashMap.empty<string, number>(),
            onSome: (value) => HashMap.make(["launch", value]),
          }),
        }),
      ).toStrictEqual(CascadeDecision.Pool());
    });
  });

  describe("coding sessions", () => {
    const coding = unit({ unitKey: "coding:changed", kind: "codingSession" });

    it("holds a coding session to a vote of 0.7", () => {
      const edges = [edge("launch:a", 0.8), edge("launch:b", 0.8)];
      const candidates = [story("launch")];

      expect(assignedTo(decide({ edges, candidates }))).toStrictEqual({
        storyId: "launch",
        rule: "similar",
      });
      expect(judgedStories(decide({ target: coding, edges, candidates }))).toStrictEqual([
        "launch",
      ]);
    });

    it("assigns a coding session whose neighbourhood sits in one story", () => {
      expect(
        assignedTo(
          decide({
            target: coding,
            edges: Array.makeBy(4, (index) => edge(`launch:${index}`, 1)),
            candidates: [bigStory("launch", 4)],
          }),
        ),
      ).toStrictEqual({ storyId: "launch", rule: "similar" });
    });

    it("needs a 0.25 lead for a coding session where a conversation needs 0.15", () => {
      const edges = Array.makeBy(4, (index) => edge(`launch:${index}`, 1));
      const candidates = [
        bigStory("launch", 4),
        story("billing", { activeUnitKeys: HashSet.make("launch:0", "launch:1", "launch:2") }),
      ];

      expect(assignedTo(decide({ edges, candidates }))).toStrictEqual({
        storyId: "launch",
        rule: "similar",
      });
      expect(judgedStories(decide({ target: coding, edges, candidates }))).toStrictEqual([
        "launch",
        "billing",
      ]);
    });

    it("still assigns a coding session on a structural link to one live story", () => {
      expect(
        assignedTo(
          decide({
            target: coding,
            edges: [edge("launch:a", 0.5, "structural")],
            candidates: [story("launch"), story("billing")],
          }),
        ),
      ).toStrictEqual({ storyId: "launch", rule: "explicit" });
    });
  });

  describe("units from another room", () => {
    const dm = unit({
      unitKey: "dm:pair:window",
      kind: "dmWindow",
      gate: Option.some(pairStoryGate("member-a", "member-b")),
    });

    it.each([
      { cosine: 0.93, count: 3, vote: 2.58 / 3.58, expected: ["launch"] },
      { cosine: 0.9, count: 5, vote: 0.8, expected: { storyId: "launch", rule: "similar" } },
    ])(
      "holds a DM's vote over the workspace story's room to 0.75 ($count at cosine $cosine)",
      ({ cosine, count, vote, expected }) => {
        const decision = decide({
          target: dm,
          crossRooms: workspaceRoom([
            ...Array.makeBy(count, (index) => [`launch:${index}`, cosine] as const),
            ["pool:a", 0.3],
          ]),
          candidates: [bigStory("launch", 5), story("billing")],
        });

        expect(
          CascadeDecision.$is("Judge")(decision) ? judgedStories(decision) : assignedTo(decision),
        ).toStrictEqual(expected);
        expect(
          CascadeDecision.$is("Judge")(decision) ? decision.candidates[0].score : scoreOf(decision),
        ).toBeCloseTo(vote);
      },
    );

    it("lets a unit from the story's own room assign at the same 0.72", () => {
      expect(
        assignedTo(
          decide({
            edges: Array.makeBy(3, (index) => edge(`launch:${index}`, 0.86)),
            candidates: [bigStory("launch", 3)],
          }),
        ),
      ).toStrictEqual({ storyId: "launch", rule: "similar" });
    });

    it("holds a coding session from another room to 0.75 rather than its own 0.7", () => {
      const coding = unit({
        unitKey: "coding:changed",
        kind: "codingSession",
        gate: Option.some(memberStoryGate("member-a")),
      });
      const candidates = [bigStory("launch", 5)];
      const roomAt = (count: number, cosine: number) =>
        workspaceRoom(Array.makeBy(count, (index) => [`launch:${index}`, cosine] as const));

      expect(
        judgedStories(decide({ target: coding, crossRooms: roomAt(3, 0.93), candidates })),
      ).toStrictEqual(["launch"]);
      expect(
        assignedTo(decide({ target: coding, crossRooms: roomAt(5, 0.9), candidates })),
      ).toStrictEqual({ storyId: "launch", rule: "similar" });
    });

    it("sends a DM whose workspace neighbours are scattered to the judge on lift, or pools it", () => {
      const crossRooms = workspaceRoom([
        ["launch:a", 0.9],
        ["billing:a", 0.88],
        ["office:a", 0.86],
        ["pool:a", 0.84],
        ["pool:b", 0.82],
      ]);

      expect(
        decide({
          target: dm,
          crossRooms,
          candidates: [story("launch"), story("billing"), story("office")],
        }),
      ).toStrictEqual(CascadeDecision.Pool());
      expect(
        judgedStories(
          decide({
            target: dm,
            crossRooms,
            candidates: [
              story("launch"),
              story("billing", { centroid: Option.some(direction(0.8)) }),
              story("office", { centroid: Option.some(direction(0.7)) }),
            ],
            centroidMedians: HashMap.make(["billing", 0.5], ["office", 0.5]),
          }),
        ),
      ).toStrictEqual(["billing", "office"]);
    });

    it("takes the stronger of the unit's own-room and the story's-room vote", () => {
      const edges = [edge("launch:a", 0.9)];
      const candidates = [
        story("launch", {
          activeUnitKeys: HashSet.make("launch:a", "launch:b", "launch:c", "launch:d", "launch:e"),
        }),
      ];
      const crossRooms = workspaceRoom([
        ["launch:b", 0.95],
        ["launch:c", 0.95],
        ["launch:d", 0.95],
        ["launch:e", 0.95],
      ]);

      expect(judgedStories(decide({ target: dm, edges, candidates }))).toStrictEqual(["launch"]);

      const decision = decide({ target: dm, edges, crossRooms, candidates });

      expect(assignedTo(decision)).toStrictEqual({ storyId: "launch", rule: "similar" });
      expect(scoreOf(decision)).toBeCloseTo(3.6 / 4.6);
    });
  });

  describe("dismissed sink", () => {
    it.each([
      { pooled: 0.4, tag: "Absorb" },
      { pooled: 0.5, tag: "Pool" },
    ])("absorbs at a vote of 0.3 for the dismissed story ($pooled: $tag)", ({ pooled, tag }) => {
      expect(
        decide({
          edges: [edge("sink:a", 0.6), edge("pool:a", pooled)],
          candidates: [story("sink", { state: "dismissed" })],
        })._tag,
      ).toBe(tag);
    });

    it("absorbs instead of judging when the dismissed story leads the vote", () => {
      const decision = decide({
        edges: [edge("sink:a", 0.9), edge("sink:b", 0.9), edge("launch:a", 0.9)],
        candidates: [story("launch"), story("sink", { state: "dismissed" })],
      });

      expect(decision).toMatchObject({ _tag: "Absorb", storyId: "sink" });
      expect(scoreOf(decision)).toBeCloseTo(1.8 / 3.7);
    });

    it("leaves a unit to the judge when a live story's vote is within the margin", () => {
      expect(
        judgedStories(
          decide({
            edges: [
              edge("sink:a", 0.9),
              edge("sink:b", 0.9),
              edge("launch:a", 0.9),
              edge("launch:b", 0.6),
            ],
            candidates: [story("launch"), story("sink", { state: "dismissed" })],
          }),
        ),
      ).toStrictEqual(["launch"]);
    });

    it.each([
      { cosine: 0.82, tag: "Absorb" },
      { cosine: 0.81, tag: "Pool" },
    ])("absorbs an unclaimed unit at centroid cosine $cosine: $tag", ({ cosine, tag }) => {
      expect(
        decide({
          candidates: [
            story("sink", { state: "dismissed", centroid: Option.some(direction(cosine)) }),
          ],
          centroidMedians: HashMap.make(["sink", 0.5]),
        })._tag,
      ).toBe(tag);
    });

    it("doesn't let a dismissed centroid near the room's median absorb", () => {
      expect(
        decide({
          candidates: [
            story("sink", { state: "dismissed", centroid: Option.some(direction(0.9)) }),
          ],
          centroidMedians: HashMap.make(["sink", 0.85]),
        }),
      ).toStrictEqual(CascadeDecision.Pool());
    });

    it("doesn't absorb on the centroid when a live story's neighbourhood claims the unit", () => {
      expect(
        judgedStories(
          decide({
            edges: [edge("launch:a", 0.5)],
            candidates: [
              story("launch"),
              story("sink", { state: "dismissed", centroid: Option.some(direction(0.95)) }),
            ],
            centroidMedians: HashMap.make(["sink", 0.2]),
          }),
        ),
      ).toStrictEqual(["launch"]);
    });

    it("lets a clear live match win over the sink", () => {
      expect(
        assignedTo(
          decide({
            edges: [edge("launch:a", 0.9), edge("launch:b", 0.9)],
            candidates: [
              story("launch"),
              story("sink", { state: "dismissed", centroid: Option.some(direction(0.95)) }),
            ],
            centroidMedians: HashMap.make(["sink", 0]),
          }),
        ),
      ).toStrictEqual({ storyId: "launch", rule: "similar" });
    });

    it("picks the closest dismissed story", () => {
      expect(
        decide({
          candidates: [
            story("near", { state: "dismissed", centroid: Option.some(direction(0.84)) }),
            story("nearer", { state: "dismissed", centroid: Option.some(direction(0.95)) }),
          ],
          centroidMedians: HashMap.make(["near", 0], ["nearer", 0]),
        }),
      ).toMatchObject({ _tag: "Absorb", storyId: "nearer" });
    });

    it("never absorbs into a dismissed story the unit was removed from", () => {
      expect(
        decide({
          candidates: [
            story("sink", {
              state: "dismissed",
              centroid: Option.some(direction(0.95)),
              removedUnitKeys: HashSet.make(UNIT_KEY),
            }),
          ],
          centroidMedians: HashMap.make(["sink", 0]),
        }),
      ).toStrictEqual(CascadeDecision.Pool());
    });
  });
});

describe("window signals", () => {
  const assign = CascadeDecision.Assign({ storyId: "launch", rule: "similar", score: 0.8 });

  it.each<{ readonly triggers: ReadonlyArray<CascadeTrigger>; readonly urgency: string }>([
    { triggers: ["decision"], urgency: "urgent" },
    { triggers: ["phase"], urgency: "urgent" },
    { triggers: ["callSummary"], urgency: "urgent" },
    { triggers: ["correction"], urgency: "urgent" },
    { triggers: [], urgency: "normal" },
  ])("is $urgency for triggers $triggers", ({ triggers, urgency }) => {
    expect(windowSignalsOf(unit({ triggers }), assign)).toStrictEqual([
      { storyId: "launch", urgency },
    ]);
    expect(
      windowSignalsOf(
        unit({ triggers }),
        CascadeDecision.Keep({ storyIds: ["home", "away"], rejudge: false }),
      ),
    ).toStrictEqual([
      { storyId: "home", urgency },
      { storyId: "away", urgency },
    ]);
  });

  it("signals a normal window for the stories a gone unit leaves", () => {
    expect(
      windowSignalsOf(
        unit({ triggers: ["decision"] }),
        CascadeDecision.Gone({ storyIds: ["home"] }),
      ),
    ).toStrictEqual([{ storyId: "home", urgency: "normal" }]);
  });

  it.each([
    CascadeDecision.Absorb({ storyId: "sink", score: 0.9 }),
    CascadeDecision.Pool(),
    CascadeDecision.Judge({ candidates: [{ storyId: "launch", score: 0.5 }] }),
    CascadeDecision.Skip(),
  ])("doesn't signal a $_tag", (decision) => {
    expect(windowSignalsOf(unit({ triggers: ["decision"] }), decision)).toStrictEqual([]);
  });

  it("merges signals per story with urgent winning", () => {
    expect(
      mergeWindowSignals([
        { storyId: "launch", urgency: "normal" },
        { storyId: "billing", urgency: "normal" },
        { storyId: "launch", urgency: "urgent" },
        { storyId: "billing", urgency: "normal" },
      ]),
    ).toStrictEqual([
      { storyId: "billing", urgency: "normal" },
      { storyId: "launch", urgency: "urgent" },
    ]);
  });
});
