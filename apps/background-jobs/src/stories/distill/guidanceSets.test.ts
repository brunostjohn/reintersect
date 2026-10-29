import type { StoryGate } from "@reintersect/effect/schema";
import type { StoryGuidanceDistill } from "./schema.ts";
import type { DistillLine, DistillSteer, GuidanceGate } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { agentChatStoryGate, memberStoryGate, pairStoryGate } from "@reintersect/effect/schema";
import { STORY_GUIDANCE_MAX_LINES } from "@reintersect/zero/mutations";
import { Array, DateTime, HashMap, Option } from "effect";
import { guidanceProblems } from "./guidanceChecks.ts";
import { answerForPlace, groupGuidanceGates, guidancePlaces, placeOfKeys } from "./guidanceSets.ts";
import { guidancePlacesUser, guidanceUser } from "./render.ts";

const AT = DateTime.unsafeMake("2026-10-20T00:00:00.000Z");

const CHAT_A = agentChatStoryGate("chat_a");

const CHAT_B = agentChatStoryGate("chat_b");

const MEMBER = memberStoryGate("member_a");

const PAIR = pairStoryGate("member_a", "member_b");

const line = (id: string): DistillLine => ({
  id,
  key: "g1",
  kind: "fact",
  text: `The ${id} line.`,
  byPerson: false,
  assertedAt: Option.none(),
  createdAt: AT,
  updatedAt: new Date("2026-10-20T00:00:00.000Z"),
  steerIds: [],
});

const steer = (id: string): DistillSteer => ({
  id,
  key: "s1",
  kind: "edit",
  name: "Ana",
  region: Option.some("body"),
  instruction: Option.none(),
  before: Option.none(),
  after: Option.some(`Ana wrote ${id}.`),
  at: AT,
});

const guidanceGate = (
  gate: StoryGate | null,
  lines: ReadonlyArray<DistillLine>,
  steers: ReadonlyArray<DistillSteer>,
): GuidanceGate => ({ gate, lines, steers });

const EMPTY: StoryGuidanceDistill = { keep: [], update: [], add: [], retire: [], memoryFacts: [] };

const PLACES = guidancePlaces([
  guidanceGate(CHAT_A, [line("chat-a-line")], [steer("chat-a-1"), steer("chat-a-2")]),
  guidanceGate(MEMBER, [line("member-line")], [steer("member-1")]),
]);

const LINES = Array.flatMap(PLACES, ({ lines }) => lines);

const STEERS = Array.flatMap(PLACES, ({ steers }) => steers);

const problemsOf = (answer: StoryGuidanceDistill) =>
  guidanceProblems({ lines: LINES, steers: STEERS, placeOf: placeOfKeys(PLACES) })(answer);

describe("groupGuidanceGates", () => {
  it("groups gates the same people read and keeps the story's own sheet and unknown gates apart", () => {
    const unknown = agentChatStoryGate("chat_unknown");
    const sets = groupGuidanceGates({
      gates: [
        guidanceGate(null, [], [steer("open")]),
        guidanceGate(CHAT_A, [], [steer("a")]),
        guidanceGate(PAIR, [], [steer("pair")]),
        guidanceGate(CHAT_B, [], [steer("b")]),
        guidanceGate(unknown, [], [steer("unknown")]),
      ],
      readerKeys: HashMap.make(
        [CHAT_A, "member_a"],
        [CHAT_B, "member_a"],
        [PAIR, "member_a,member_b"],
      ),
    });

    expect(Array.map(sets, (set) => Array.map(set, ({ gate }) => gate))).toStrictEqual([
      [null],
      [CHAT_A, CHAT_B],
      [PAIR],
      [unknown],
    ]);
  });
});

describe("guidancePlaces", () => {
  it("numbers lines and steers across the set's places", () => {
    expect(
      Array.map(PLACES, ({ key, gate, lines, steers }) => ({
        key,
        gate,
        lines: Array.map(lines, (each) => each.key),
        steers: Array.map(steers, (each) => each.key),
      })),
    ).toStrictEqual([
      { key: "p1", gate: CHAT_A, lines: ["g1"], steers: ["s1", "s2"] },
      { key: "p2", gate: MEMBER, lines: ["g2"], steers: ["s3"] },
    ]);
  });
});

describe("guidanceProblems for a set", () => {
  it("refuses a fact line citing steers from two places", () => {
    expect(
      problemsOf({
        ...EMPTY,
        add: [{ kind: "fact", text: "Ana leads the pricing work.", steerIds: ["s1", "s3"] }],
      }),
    ).toContainEqual(expect.stringContaining("cites steers from more than one place"));
  });

  it("refuses an update that cites another place's steer", () => {
    expect(
      problemsOf({
        ...EMPTY,
        update: [{ id: "g2", text: "Ana leads the paywall work.", steerIds: ["s1"] }],
      }),
    ).toContainEqual(expect.stringContaining("g2 is in p2 but cites steers from another place"));
  });

  it("checks each place's sheet on its own", () => {
    const fullPlaces = guidancePlaces([
      guidanceGate(
        CHAT_A,
        Array.makeBy(STORY_GUIDANCE_MAX_LINES, (index) => line(`full-${index}`)),
        [steer("chat-a-1")],
      ),
      guidanceGate(MEMBER, [], [steer("member-1")]),
    ]);
    const fullLines = Array.flatMap(fullPlaces, ({ lines }) => lines);
    const fullSteers = Array.flatMap(fullPlaces, ({ steers }) => steers);
    const sheet = (steerId: string) =>
      Array.filter(
        guidanceProblems({
          lines: fullLines,
          steers: fullSteers,
          placeOf: placeOfKeys(fullPlaces),
        })({
          ...EMPTY,
          keep: Array.map(fullLines, ({ key }) => key),
          add: [{ kind: "instruction", text: "Keep pricing out of Now.", steerIds: [steerId] }],
        }),
        (problem) => problem.includes("would hold"),
      );

    expect(sheet("s2")).toStrictEqual([]);
    expect(sheet("s1")).toStrictEqual([
      expect.stringContaining(`The sheet for p1 would hold ${STORY_GUIDANCE_MAX_LINES + 1} lines`),
    ]);
  });
});

describe("answerForPlace", () => {
  it("gives every line and memory fact to the one place its steers come from", () => {
    const answer: StoryGuidanceDistill = {
      keep: ["g1", "g2"],
      update: [{ id: "g2", text: "Ana leads the paywall work.", steerIds: ["s3"] }],
      add: [
        { kind: "fact", text: "Ana leads the pricing work.", steerIds: ["s1", "s2"] },
        { kind: "fact", text: "Mixed.", steerIds: ["s1", "s3"] },
      ],
      retire: [],
      memoryFacts: [
        { steerId: "s2", text: "Ana leads pricing." },
        { steerId: "s3", text: "Ana owns the paywall." },
      ],
    };
    const [chat, member] = PLACES;

    expect(Option.map(Option.fromNullable(chat), (place) => answerForPlace(answer, place))).toEqual(
      Option.some({
        keep: ["g1"],
        update: [],
        add: [{ kind: "fact", text: "Ana leads the pricing work.", steerIds: ["s1", "s2"] }],
        retire: [],
        memoryFacts: [{ steerId: "s2", text: "Ana leads pricing." }],
      }),
    );
    expect(
      Option.map(Option.fromNullable(member), (place) => answerForPlace(answer, place)),
    ).toEqual(
      Option.some({
        keep: ["g2"],
        update: [{ id: "g2", text: "Ana leads the paywall work.", steerIds: ["s3"] }],
        add: [],
        retire: [],
        memoryFacts: [{ steerId: "s3", text: "Ana owns the paywall." }],
      }),
    );
  });
});

describe("guidancePlacesUser", () => {
  it("renders one place exactly as before and tags every line and steer with its place otherwise", () => {
    const [chat] = PLACES;
    const single = guidancePlaces([
      guidanceGate(CHAT_A, [line("chat-a-line")], [steer("chat-a-1")]),
    ]);
    const multi = guidancePlacesUser({ title: "Pricing", places: PLACES });

    expect(guidancePlacesUser({ title: "Pricing", places: single })).toBe(
      guidanceUser({
        title: "Pricing",
        lines: Array.flatMap(single, ({ lines }) => lines),
        steers: Array.flatMap(single, ({ steers }) => steers),
      }),
    );
    expect(multi).toContain(`<line key="g2" place="p2"`);
    expect(multi).toContain(`<steer key="s3" place="p2"`);
    expect(multi).toContain("Room in p1: 1 of");
    expect(chat?.key).toBe("p1");
  });
});
