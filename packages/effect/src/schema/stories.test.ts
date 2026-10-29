import { describe, expect, it } from "@effect/vitest";
import { Array, Either, Equal, Option, Order, Schema } from "effect";
import {
  agentChatStoryGate,
  circleStoryGate,
  decodeStoryGate,
  formatStoryGate,
  memberStoryGate,
  ParsedStoryGate,
  pairStoryGate,
  parseStoryGate,
  STORY_BRIEF_MAX_SENTENCES,
  STORY_PHASE_RANK,
  STORY_PHASES,
  StoryAudience,
  StoryBriefSentenceSchema,
  StoryBriefSentencesSchema,
  StoryCitationRefsSchema,
  StoryGateSchema,
  storyAudienceKind,
} from "./stories";

const isStoryGate = Schema.is(StoryGateSchema);

const INVALID_GATES = [
  "pair:b:a",
  "pair:a:a",
  "pair:b:B",
  "thing:x",
  "Circle:x",
  "circle:",
  "member:",
  "pair::b",
  "pair:a:",
  "circle:a:b",
  "member:a:b",
  "pair:a",
  "pair:a:b:c",
  "agentChat:a b",
  "agentChat:a.b",
  "story",
  "",
];

const sentence = (overrides: Partial<typeof StoryBriefSentenceSchema.Encoded> = {}) => ({
  section: "direction",
  text: "Ship the launch plan.",
  storyIds: ["s1"],
  sources: [{ kind: "conversation", id: "c1" }],
  gates: [],
  accessGates: [],
  ...overrides,
});

const decodesSentence = (value: unknown) =>
  Either.isRight(Schema.decodeUnknownEither(StoryBriefSentenceSchema)(value));

describe("story gates", () => {
  it("round-trips every gate kind through parse and format", () => {
    const gates = [
      circleStoryGate("team1"),
      pairStoryGate("membera", "memberb"),
      agentChatStoryGate("chat1"),
      memberStoryGate("member1"),
    ];

    expect(gates).toStrictEqual([
      "circle:team1",
      "pair:membera:memberb",
      "agentChat:chat1",
      "member:member1",
    ]);

    for (const gate of gates) {
      expect(formatStoryGate(parseStoryGate(gate))).toBe(gate);
    }
  });

  it("parses each kind into its tagged shape", () => {
    expect(
      Equal.equals(
        parseStoryGate(circleStoryGate("team1")),
        ParsedStoryGate.Circle({ teamId: "team1" }),
      ),
    ).toBe(true);
    expect(
      Equal.equals(
        parseStoryGate(pairStoryGate("b", "a")),
        ParsedStoryGate.Pair({ memberAId: "a", memberBId: "b" }),
      ),
    ).toBe(true);
    expect(
      Equal.equals(
        parseStoryGate(agentChatStoryGate("chat1")),
        ParsedStoryGate.AgentChat({ agentConversationId: "chat1" }),
      ),
    ).toBe(true);
    expect(
      Equal.equals(
        parseStoryGate(memberStoryGate("m1")),
        ParsedStoryGate.Member({ memberId: "m1" }),
      ),
    ).toBe(true);
  });

  it("orders pair ids regardless of argument order", () => {
    expect(pairStoryGate("b", "a")).toBe("pair:a:b");
    expect(pairStoryGate("a", "b")).toBe("pair:a:b");
    expect(formatStoryGate(ParsedStoryGate.Pair({ memberAId: "b", memberBId: "a" }))).toBe(
      "pair:a:b",
    );
  });

  it("accepts canonical gates", () => {
    expect(isStoryGate("circle:clx0abc9")).toBe(true);
    expect(isStoryGate("pair:a1:b2")).toBe(true);
    expect(isStoryGate("agentChat:z9")).toBe(true);
    expect(isStoryGate("member:m")).toBe(true);
  });

  it("accepts ids with hyphens, underscores and uppercase letters", () => {
    expect(isStoryGate("circle:seedcx-import-channel-vandelay")).toBe(true);
    expect(isStoryGate("member:Member_1")).toBe(true);
    expect(isStoryGate("agentChat:CHAT-1_a")).toBe(true);
    expect(isStoryGate("pair:B-1:a_2")).toBe(true);
    expect(circleStoryGate("seedcx-import-channel-vandelay")).toBe(
      "circle:seedcx-import-channel-vandelay",
    );
    expect(pairStoryGate("b", "B")).toBe("pair:B:b");
  });

  it("rejects reversed or repeated pairs, unknown kinds, empty ids, colons in ids and extra segments", () => {
    for (const gate of INVALID_GATES) {
      expect(isStoryGate(gate)).toBe(false);
    }
  });

  it("refuses to build a gate from an invalid id", () => {
    expect(() => circleStoryGate("team:1")).toThrow();
    expect(() => memberStoryGate("")).toThrow();
    expect(() => agentChatStoryGate("chat 1")).toThrow();
    expect(() => pairStoryGate("a", "b:c")).toThrow();
  });

  it("gives a pair of one member to that member alone", () => {
    expect(pairStoryGate("m1", "m1")).toBe(memberStoryGate("m1"));
    expect(pairStoryGate("m1", "m1")).toBe("member:m1");
    expect(isStoryGate("pair:m1:m1")).toBe(false);
  });

  it("decodes valid input and returns None for invalid input", () => {
    expect(
      Equal.equals(
        decodeStoryGate("pair:a:b"),
        Option.some(ParsedStoryGate.Pair({ memberAId: "a", memberBId: "b" })),
      ),
    ).toBe(true);

    for (const gate of INVALID_GATES) {
      expect(Option.isNone(decodeStoryGate(gate))).toBe(true);
    }
  });
});

describe("storyAudienceKind", () => {
  it("names the workspace audience and each gated audience by its gate kind", () => {
    expect(storyAudienceKind(StoryAudience.Workspace())).toBe("workspace");
    expect(storyAudienceKind(StoryAudience.Gated({ gate: circleStoryGate("t1") }))).toBe("circle");
    expect(storyAudienceKind(StoryAudience.Gated({ gate: pairStoryGate("a", "b") }))).toBe("pair");
    expect(storyAudienceKind(StoryAudience.Gated({ gate: agentChatStoryGate("c1") }))).toBe(
      "agentChat",
    );
    expect(storyAudienceKind(StoryAudience.Gated({ gate: memberStoryGate("m1") }))).toBe("member");
  });
});

describe("STORY_PHASE_RANK", () => {
  it("ranks every phase exactly once with distinct ranks", () => {
    const ranked = Object.keys(STORY_PHASE_RANK);
    const ranks = Object.values(STORY_PHASE_RANK);

    expect(Array.sort(ranked, Order.string)).toStrictEqual(Array.sort(STORY_PHASES, Order.string));
    expect(new Set(ranks).size).toBe(STORY_PHASES.length);
  });

  it("ranks the phases that need attention highest so lists sort descending", () => {
    expect(STORY_PHASE_RANK.waiting).toBeGreaterThan(STORY_PHASE_RANK.doing);
    expect(STORY_PHASE_RANK.doing).toBeGreaterThan(STORY_PHASE_RANK.discussing);
    expect(STORY_PHASE_RANK.discussing).toBeGreaterThan(STORY_PHASE_RANK.quiet);
    expect(STORY_PHASE_RANK.quiet).toBeGreaterThan(STORY_PHASE_RANK.done);
  });
});

describe("brief schemas", () => {
  it("accepts a sentence at every cap", () => {
    expect(
      decodesSentence(
        sentence({
          text: "a".repeat(400),
          storyIds: ["s1", "s2", "s3"],
          sources: Array.makeBy(5, (index) => ({ kind: "decision" as const, id: `d${index}` })),
        }),
      ),
    ).toBe(true);
  });

  it("rejects a sentence past any cap", () => {
    expect(decodesSentence(sentence({ text: "a".repeat(401) }))).toBe(false);
    expect(decodesSentence(sentence({ storyIds: ["s1", "s2", "s3", "s4"] }))).toBe(false);
    expect(
      decodesSentence(
        sentence({
          sources: Array.makeBy(6, (index) => ({ kind: "call" as const, id: `c${index}` })),
        }),
      ),
    ).toBe(false);
  });

  it("rejects an unknown source kind", () => {
    expect(decodesSentence({ ...sentence(), sources: [{ kind: "dm", id: "x" }] })).toBe(false);
  });

  it("keeps each sentence's section and the gates its material needs", () => {
    expect(decodesSentence(sentence({ section: "waiting", gates: [circleStoryGate("t1")] }))).toBe(
      true,
    );
    expect(decodesSentence({ ...sentence(), section: "summary" })).toBe(false);
    expect(decodesSentence({ ...sentence(), gates: ["thing:x"] })).toBe(false);
    expect(decodesSentence({ ...sentence(), section: undefined })).toBe(false);
  });

  it("keeps the gates of everything private a sentence's stories showed, apart from its lock", () => {
    expect(decodesSentence(sentence({ gates: [], accessGates: [circleStoryGate("t1")] }))).toBe(
      true,
    );
    expect(decodesSentence({ ...sentence(), accessGates: ["thing:x"] })).toBe(false);
    expect(decodesSentence({ ...sentence(), accessGates: undefined })).toBe(false);
  });

  it("caps the brief at three sentences for each of its four sections", () => {
    const decode = Schema.decodeUnknownEither(StoryBriefSentencesSchema);

    expect(STORY_BRIEF_MAX_SENTENCES).toBe(12);
    expect(Either.isRight(decode(Array.makeBy(12, () => sentence())))).toBe(true);
    expect(Either.isLeft(decode(Array.makeBy(13, () => sentence())))).toBe(true);
  });

  it("caps citation refs at eight", () => {
    const decode = Schema.decodeUnknownEither(StoryCitationRefsSchema);
    const ref = (index: number) => ({ kind: "message", id: `m${index}` });

    expect(Either.isRight(decode(Array.makeBy(8, ref)))).toBe(true);
    expect(Either.isLeft(decode(Array.makeBy(9, ref)))).toBe(true);
  });
});
