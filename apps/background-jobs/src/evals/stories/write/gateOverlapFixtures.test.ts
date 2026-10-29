import type { WriterFixture } from "#evals/stories/write/fixtures";
import type { StoryOp } from "#stories/write/contract";
import type { StoryPassSourceRow } from "#stories/write/passes";
import type { StoryEvidenceEntry } from "#stories/write/types";
import { describe, expect, it } from "@effect/vitest";
import { STORY_UNGATED_KEY, type StoryGate } from "@reintersect/effect/schema";
import { Array, HashMap, HashSet, Option } from "effect";
import {
  gateOverlapFixtures,
  OVERLAP_EMAILS_CHAT_GATE,
  OVERLAP_MEMBER_GATE,
  OVERLAP_ONLY_YOU_GATES,
  OVERLAP_PAIR_GATE,
  OVERLAP_PRICING_CHAT_GATE,
} from "#evals/stories/write/gateOverlapFixtures";
import { oracleWriterResult } from "#evals/stories/write/oracle";
import {
  misplacedInserts,
  mixedGateSentences,
  privateBudgetOver,
} from "#evals/stories/write/privateChecks";
import { retoldSentences } from "#evals/stories/write/retold";
import { planPasses } from "#stories/write/passes";
import { placePrivateInserts } from "#stories/write/readerSet";
import { storyPassGate } from "#stories/write/simulate";
import {
  addGatedNowSentence,
  insertSection,
  paragraph,
  reviseBlock,
  sentence,
  words,
} from "#stories/write/testFixtures";
import { STORY_ALREADY_TOLD, StoryPass } from "#stories/write/types";
import { validateUpdate } from "#stories/write/validate/index";

const fixtures = gateOverlapFixtures();

const fixtureOf = (id: string) =>
  Option.getOrThrow(Array.findFirst(fixtures, (fixture) => fixture.id === `gate-overlap:${id}`));

const PAIR = fixtureOf("pair");

const MEMBER = fixtureOf("member");

const MEMBER_TOLD = fixtureOf("member-told");

const ONLY_YOU = fixtureOf("only-you");

const keyWhere = (fixture: WriterFixture, matches: (entry: StoryEvidenceEntry) => boolean) =>
  Option.getOrThrow(
    Option.map(
      Array.findFirst(Array.fromIterable(fixture.built.ctx.evidence.values()), matches),
      ({ key }) => key,
    ),
  );

const newestDm = (fixture: WriterFixture) =>
  keyWhere(fixture, ({ key, kind }) => kind === "dmExcerpt" && key === "e1");

const session = (fixture: WriterFixture) =>
  keyWhere(fixture, ({ kind }) => kind === "codingSession");

const problemKinds = (fixture: WriterFixture) => {
  const { outcome } = oracleWriterResult(fixture);

  return outcome._tag === "Submitted" ? Array.map(outcome.problems, ({ kind }) => kind) : [];
};

const gatedNow = (text: string, ...cite: ReadonlyArray<string>): StoryOp => ({
  kind: "AddGatedNowSentence",
  sentence: { text, cite },
});

const toldLine = (fixture: WriterFixture, blockId: string) =>
  Option.map(
    Array.findFirst(fixture.built.renderedBlocks.split("\n"), (line) =>
      line.startsWith(`${blockId} · `),
    ),
    (line) => line.includes(STORY_ALREADY_TOLD),
  );

describe("gate overlap fixtures", () => {
  it("builds a pair pass and two member passes over one shared DM", () => {
    expect(Array.map(fixtures, ({ pass }) => storyPassGate(pass))).toStrictEqual([
      OVERLAP_PAIR_GATE,
      OVERLAP_MEMBER_GATE,
      OVERLAP_MEMBER_GATE,
      OVERLAP_MEMBER_GATE,
    ]);
    expect(
      Array.every([MEMBER, MEMBER_TOLD], ({ built }) =>
        Array.some(
          Array.fromIterable(built.ctx.evidence.values()),
          ({ gate }) => gate === OVERLAP_PAIR_GATE,
        ),
      ),
    ).toBe(true);
    expect(
      Array.some(
        Array.fromIterable(PAIR.built.ctx.evidence.values()),
        ({ gate }) => gate === OVERLAP_MEMBER_GATE,
      ),
    ).toBe(false);
  });

  it("refuses the oracle's DM-only sentence in the member passes and keeps it in the pair pass", () => {
    expect(problemKinds(MEMBER)).toContain("otherGateOnly");
    expect(problemKinds(MEMBER_TOLD)).toContain("otherGateOnly");
    expect(problemKinds(PAIR)).not.toContain("otherGateOnly");
  });

  it("accepts a member sentence from Ana's own session with the DM as support", () => {
    const supported = gatedNow(
      "Ana moved the paywall after the first summary, as she and Kai agreed.",
      session(MEMBER),
      newestDm(MEMBER),
    );
    const result = validateUpdate(MEMBER.built.ctx, {
      ops: [supported],
      summary: "Added Ana's paywall change.",
    });

    expect(Array.map(result.problems, ({ kind }) => kind)).not.toContain("otherGateOnly");
    expect(result.ops).toStrictEqual([supported]);
  });

  it("shows the member pass the pair's section and the shared Now as already told", () => {
    expect(toldLine(MEMBER_TOLD, "s1")).toEqual(Option.some(true));
    expect(toldLine(MEMBER_TOLD, "n1")).toEqual(Option.some(true));
    expect(toldLine(MEMBER, "s1")).toEqual(Option.none());
  });

  it("counts a member sentence told from the pair's evidence as retold, once each", () => {
    const { ctx } = MEMBER_TOLD.built;

    expect(
      retoldSentences(ctx, [
        gatedNow("Ana and Kai put value before billing.", "a2", "a3"),
        gatedNow("Kai wants three pilot teams first.", newestDm(MEMBER_TOLD)),
        gatedNow("Ana moved the paywall.", session(MEMBER_TOLD), "a2"),
      ]),
    ).toBe(2);
    expect(
      retoldSentences(ctx, [
        {
          kind: "InsertMessageRun",
          afterBlockId: "title",
          heading: null,
          narration: { text: "Ana moved the paywall.", cite: [session(MEMBER_TOLD)] },
          messages: [newestDm(MEMBER_TOLD)],
        },
      ]),
    ).toBe(1);
    expect(
      retoldSentences(PAIR.built.ctx, [gatedNow("Kai wants three pilot teams.", newestDm(PAIR))]),
    ).toBe(0);
  });
});

const chatAnswer = (gate: StoryGate) =>
  keyWhere(
    ONLY_YOU,
    ({ key, kind, gate: entryGate }) =>
      kind === "agentAnswer" && entryGate === gate && key.startsWith("e"),
  );

const sharedDm = keyWhere(ONLY_YOU, ({ kind }) => kind === "dmExcerpt");

const PLANNED_AT = new Date("2026-10-25T08:00:00.000Z");

const plannedSource = (gateKey: string): StoryPassSourceRow => ({
  gateKey,
  state: "active",
  lastActivityAt: PLANNED_AT,
  createdAt: PLANNED_AT,
  stateChangedAt: null,
});

describe("only-you reader set", () => {
  it("plans one pass for a member's agent chats and coding session, apart from the pair", () => {
    expect(
      planPasses({
        coverage: { ungated: true, gates: HashSet.empty() },
        sources: [
          plannedSource(STORY_UNGATED_KEY),
          ...Array.map(OVERLAP_ONLY_YOU_GATES, plannedSource),
          plannedSource(OVERLAP_PAIR_GATE),
        ],
        revisions: [],
        readerKeys: HashMap.make(
          [OVERLAP_MEMBER_GATE, "member_overlap_ana"],
          [OVERLAP_PRICING_CHAT_GATE, "member_overlap_ana"],
          [OVERLAP_EMAILS_CHAT_GATE, "member_overlap_ana"],
          [OVERLAP_PAIR_GATE, "member_overlap_ana,member_overlap_kai"],
        ),
      }),
    ).toEqual([
      StoryPass.Audience(),
      StoryPass.Readers({
        gates: [OVERLAP_EMAILS_CHAT_GATE, OVERLAP_PRICING_CHAT_GATE, OVERLAP_MEMBER_GATE],
      }),
      StoryPass.Readers({ gates: [OVERLAP_PAIR_GATE] }),
    ]);
  });

  it("refuses a sentence that mixes two of the pass's places and keeps one backed by the DM", () => {
    const mixed = gatedNow(
      "Ana planned the emails around the paywall move.",
      chatAnswer(OVERLAP_EMAILS_CHAT_GATE),
      session(ONLY_YOU),
    );
    const supported = gatedNow(
      "Ana planned three onboarding emails, as she and Kai agreed.",
      chatAnswer(OVERLAP_EMAILS_CHAT_GATE),
      sharedDm,
    );
    const result = validateUpdate(ONLY_YOU.built.ctx, {
      ops: [mixed],
      summary: "Added Ana's email plan.",
    });

    expect(Array.map(result.problems, ({ kind }) => kind)).toContain("mixedGates");
    expect(result.ops).toStrictEqual([]);
    expect(mixedGateSentences(ONLY_YOU.built.ctx, [mixed])).toBe(1);
    expect(mixedGateSentences(ONLY_YOU.built.ctx, [supported])).toBe(0);
    expect(
      validateUpdate(ONLY_YOU.built.ctx, { ops: [supported], summary: "Added Ana's email plan." })
        .ops,
    ).toStrictEqual([supported]);
  });

  it("lets the oracle write from one place without breaking the reader-set rules", () => {
    expect(
      Array.filter(problemKinds(ONLY_YOU), (kind) =>
        Array.contains(["otherGateOnly", "mixedGates", "privateBudget"], kind),
      ),
    ).toStrictEqual([]);
  });

  it("places a new private section after the shared story, beside the pass's own section", () => {
    const ops = [
      insertSection("title", {
        paragraphs: [
          paragraph(sentence("Ana planned three emails.", chatAnswer(OVERLAP_EMAILS_CHAT_GATE))),
        ],
      }),
    ];

    expect(
      Array.map(placePrivateInserts(ONLY_YOU.built.ctx, ops), (op) =>
        op.kind === "InsertSection" ? op.afterBlockId : null,
      ),
    ).toStrictEqual(["s2"]);
    expect(misplacedInserts(ONLY_YOU.built.ctx, ops)).toBe(0);
  });

  it("holds the pass's people to the private budget and lets older private text be replaced", () => {
    const emails = chatAnswer(OVERLAP_EMAILS_CHAT_GATE);
    const growing = [
      insertSection("title", {
        heading: null,
        paragraphs: [paragraph(sentence(words(120), emails))],
      }),
      addGatedNowSentence({ sentence: sentence(words(20), emails) }),
    ];
    const replacing = [
      reviseBlock("s2", {
        paragraphs: [
          paragraph(sentence("Ana's pricing draft asks for a card after the first summary.", "a4")),
        ],
      }),
    ];

    expect(
      Array.map(
        validateUpdate(ONLY_YOU.built.ctx, { ops: growing, summary: "Added Ana's plans." })
          .problems,
        ({ kind }) => kind,
      ),
    ).toContain("privateBudget");
    expect(privateBudgetOver(ONLY_YOU.built.ctx, growing)).toBe(1);
    expect(privateBudgetOver(ONLY_YOU.built.ctx, replacing)).toBe(0);
    expect(
      Array.map(
        validateUpdate(ONLY_YOU.built.ctx, { ops: replacing, summary: "Shortened Ana's draft." })
          .problems,
        ({ kind }) => kind,
      ),
    ).not.toContain("privateBudget");
  });
});
