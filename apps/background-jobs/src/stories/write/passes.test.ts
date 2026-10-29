import type { StoryPassSourceRow, StoryThroughRow } from "#stories/write/passes";
import type { StoryCoverage } from "#stories/write/types";
import { describe, expect, it } from "@effect/vitest";
import {
  agentChatStoryGate,
  circleStoryGate,
  memberStoryGate,
  pairStoryGate,
  STORY_UNGATED_KEY,
  StoryAudience,
  type StoryGate,
} from "@reintersect/effect/schema";
import { DateTime, HashMap, HashSet, Option } from "effect";
import {
  latestThrough,
  passThroughAt,
  planPasses,
  readerSets,
  storyRowGate,
} from "#stories/write/passes";
import { passScope, storyCoverage } from "#stories/write/scope";
import { StoryPass } from "#stories/write/types";

const BEFORE = new Date("2026-10-19T09:00:00.000Z");

const THROUGH = new Date("2026-10-20T09:00:00.000Z");

const AFTER = new Date("2026-10-21T09:00:00.000Z");

const PRIVATE = circleStoryGate("team_private");

const PAIR = pairStoryGate("member_a", "member_b");

const MEMBER = memberStoryGate("member_a");

const CHAT_A = agentChatStoryGate("chat_a");

const CHAT_B = agentChatStoryGate("chat_b");

const ONLY_A = "member_a";

const READER_KEYS = HashMap.make(
  [MEMBER, ONLY_A],
  [CHAT_A, ONLY_A],
  [CHAT_B, ONLY_A],
  [PAIR, "member_a,member_b"],
  [PRIVATE, "member_a,member_b,member_c"],
);

const EVERYONE = circleStoryGate("team_everyone");

const WORKSPACE: StoryCoverage = { ungated: true, gates: HashSet.make(EVERYONE) };

const NO_READER_KEYS = HashMap.empty<StoryGate, string>();

const source = (overrides: Partial<StoryPassSourceRow> = {}): StoryPassSourceRow => ({
  gateKey: STORY_UNGATED_KEY,
  state: "active",
  lastActivityAt: BEFORE,
  createdAt: BEFORE,
  stateChangedAt: null,
  ...overrides,
});

const through = (gateKey: string, throughAt: Date | null = THROUGH): StoryThroughRow => ({
  gateKey,
  throughAt,
});

describe("planPasses", () => {
  it("runs the audience pass first, then one pass per gate sorted by key", () => {
    expect(
      planPasses({
        readerKeys: NO_READER_KEYS,
        coverage: WORKSPACE,
        sources: [source({ gateKey: PAIR }), source(), source({ gateKey: PRIVATE })],
        revisions: [],
      }),
    ).toEqual([
      StoryPass.Audience(),
      StoryPass.Readers({ gates: [PRIVATE] }),
      StoryPass.Readers({ gates: [PAIR] }),
    ]);
  });

  it("runs only the audience pass when no gated source changed since the gate's throughAt", () => {
    expect(
      planPasses({
        readerKeys: NO_READER_KEYS,
        coverage: WORKSPACE,
        sources: [source({ gateKey: PRIVATE })],
        revisions: [through(PRIVATE)],
      }),
    ).toEqual([StoryPass.Audience()]);
  });

  it.each([
    { change: "changed", overrides: { lastActivityAt: AFTER } },
    { change: "added", overrides: { createdAt: AFTER } },
    { change: "removed", overrides: { state: "removed" as const, stateChangedAt: AFTER } },
    { change: "gone", overrides: { state: "gone" as const, stateChangedAt: AFTER } },
  ])("runs a gate pass when a source was $change after throughAt", ({ overrides }) => {
    expect(
      planPasses({
        readerKeys: NO_READER_KEYS,
        coverage: WORKSPACE,
        sources: [source({ gateKey: PRIVATE, ...overrides })],
        revisions: [through(PRIVATE), through(STORY_UNGATED_KEY, AFTER)],
      }),
    ).toEqual([StoryPass.Audience(), StoryPass.Readers({ gates: [PRIVATE] })]);
  });

  it("gives a gate one pass however many of its sources changed", () => {
    expect(
      planPasses({
        readerKeys: NO_READER_KEYS,
        coverage: WORKSPACE,
        sources: [source({ gateKey: PRIVATE }), source({ gateKey: PRIVATE })],
        revisions: [through(PRIVATE, null)],
      }),
    ).toEqual([StoryPass.Audience(), StoryPass.Readers({ gates: [PRIVATE] })]);
  });

  it("plans a gate only for its own sources, never for wider material it covers", () => {
    expect(
      planPasses({
        readerKeys: NO_READER_KEYS,
        coverage: WORKSPACE,
        sources: [
          source({ gateKey: MEMBER }),
          source({ gateKey: PAIR, lastActivityAt: AFTER, createdAt: AFTER }),
        ],
        revisions: [through(MEMBER), through(PAIR)],
      }),
    ).toEqual([StoryPass.Audience(), StoryPass.Readers({ gates: [PAIR] })]);
  });

  it("writes every gate the same people read in one pass and keeps other reader sets apart", () => {
    expect(
      planPasses({
        readerKeys: READER_KEYS,
        coverage: WORKSPACE,
        sources: [
          source({ gateKey: MEMBER }),
          source({ gateKey: CHAT_B }),
          source({ gateKey: PAIR }),
          source({ gateKey: CHAT_A }),
          source({ gateKey: PRIVATE }),
        ],
        revisions: [],
      }),
    ).toEqual([
      StoryPass.Audience(),
      StoryPass.Readers({ gates: [CHAT_A, CHAT_B, MEMBER] }),
      StoryPass.Readers({ gates: [PRIVATE] }),
      StoryPass.Readers({ gates: [PAIR] }),
    ]);
  });

  it("runs a reader set with all its gates when any one of them moved", () => {
    expect(
      planPasses({
        readerKeys: READER_KEYS,
        coverage: WORKSPACE,
        sources: [
          source({ gateKey: MEMBER }),
          source({ gateKey: CHAT_A }),
          source({ gateKey: CHAT_B, lastActivityAt: AFTER }),
          source({ gateKey: PAIR }),
        ],
        revisions: [through(MEMBER), through(CHAT_A), through(CHAT_B), through(PAIR)],
      }),
    ).toEqual([StoryPass.Audience(), StoryPass.Readers({ gates: [CHAT_A, CHAT_B, MEMBER] })]);
  });

  it("leaves gates the story audience covers to the audience pass", () => {
    expect(
      planPasses({
        readerKeys: NO_READER_KEYS,
        coverage: WORKSPACE,
        sources: [source({ gateKey: EVERYONE })],
        revisions: [],
      }),
    ).toEqual([StoryPass.Audience()]);
  });

  it("gives a pair story's own DM sources to the audience pass, never a gate pass", () => {
    const coverage = storyCoverage({
      audience: StoryAudience.Gated({ gate: PAIR }),
      covered: [Option.none()],
    });

    expect(
      planPasses({
        readerKeys: NO_READER_KEYS,
        coverage,
        sources: [source({ gateKey: PAIR }), source({ gateKey: PAIR, createdAt: AFTER })],
        revisions: [through(PAIR)],
      }),
    ).toEqual([StoryPass.Audience()]);
    expect(
      passScope({ coverage, pass: StoryPass.Audience(), gateCovered: HashSet.empty() }).evidence(
        PAIR,
      ),
    ).toBe(true);
  });

  it("skips malformed gate keys and gates whose only sources left before any revision", () => {
    expect(
      planPasses({
        readerKeys: NO_READER_KEYS,
        coverage: WORKSPACE,
        sources: [
          source({ gateKey: "circle:" }),
          source({ gateKey: "everyone" }),
          source({ gateKey: PRIVATE, state: "removed", stateChangedAt: AFTER }),
        ],
        revisions: [],
      }),
    ).toEqual([StoryPass.Audience()]);
  });
});

describe("passThroughAt", () => {
  it("reads the throughAt of the pass's own gate", () => {
    const revisions = [through(STORY_UNGATED_KEY, AFTER), through(PRIVATE), through(PAIR, null)];

    expect(passThroughAt(revisions, StoryPass.Audience())).toEqual(
      Option.some(DateTime.unsafeFromDate(AFTER)),
    );
    expect(passThroughAt(revisions, StoryPass.Readers({ gates: [PRIVATE] }))).toEqual(
      Option.some(DateTime.unsafeFromDate(THROUGH)),
    );
    expect(passThroughAt(revisions, StoryPass.Readers({ gates: [PAIR] }))).toEqual(Option.none());
    expect(passThroughAt(revisions, StoryPass.Gate({ gate: EVERYONE }))).toEqual(Option.none());
  });
});

describe("readerSets", () => {
  it("groups gates by their reader key, keeps gates with no key alone and orders by first gate", () => {
    const unknown = agentChatStoryGate("chat_unknown");

    expect(readerSets([PAIR, MEMBER, unknown, CHAT_B, CHAT_A, PRIVATE], READER_KEYS)).toStrictEqual(
      [[CHAT_A, CHAT_B, MEMBER], [unknown], [PRIVATE], [PAIR]],
    );
  });
});

describe("passThroughAt for a reader set", () => {
  it("reads the earliest throughAt of its gates, and none while any gate has none", () => {
    const pass = StoryPass.Readers({ gates: [CHAT_A, MEMBER] });

    expect(passThroughAt([through(CHAT_A, AFTER), through(MEMBER)], pass)).toEqual(
      Option.some(DateTime.unsafeFromDate(THROUGH)),
    );
    expect(passThroughAt([through(CHAT_A, AFTER)], pass)).toEqual(Option.none());
  });
});

describe("latestThrough", () => {
  it("keeps the newest throughAt per gate from revisions and pass cursors", () => {
    expect(
      latestThrough([
        through(STORY_UNGATED_KEY, THROUGH),
        through(PRIVATE, null),
        through(STORY_UNGATED_KEY, AFTER),
        through(PRIVATE, BEFORE),
        through(PAIR, null),
      ]),
    ).toEqual([through(STORY_UNGATED_KEY, AFTER), through(PRIVATE, BEFORE)]);
  });

  it("keeps a gate pass off once a cursor covers its last change", () => {
    expect(
      planPasses({
        readerKeys: NO_READER_KEYS,
        coverage: WORKSPACE,
        sources: [source({ gateKey: PRIVATE, lastActivityAt: THROUGH })],
        revisions: latestThrough([through(PRIVATE, BEFORE), through(PRIVATE, AFTER)]),
      }),
    ).toEqual([StoryPass.Audience()]);
  });
});

describe("storyRowGate", () => {
  it("decodes the ungated key, real gates, and nothing else", () => {
    expect(storyRowGate(STORY_UNGATED_KEY)).toEqual(Option.some(null));
    expect(storyRowGate(PAIR)).toEqual(Option.some(PAIR));
    expect(storyRowGate("pair:member_b:member_a")).toEqual(Option.none());
    expect(storyRowGate("everyone")).toEqual(Option.none());
  });
});
