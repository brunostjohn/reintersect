import type { StoryReadBlock } from "@reintersect/story-doc";
import type { StoryBlockView, StoryPassContext } from "#stories/write/types";
import type { HistoryEra } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { agentChatStoryGate, memberStoryGate, type StoryGate } from "@reintersect/effect/schema";
import { paragraph, storyDocJson, text } from "@reintersect/story-doc/testing";
import {
  STORY_HISTORY_AT_ATTR,
  STORY_HISTORY_UNTIL_ATTR,
} from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, Either, HashSet, Option } from "effect";
import { compileOp } from "#stories/write/compile";
import { historyLead, historyPeriodLabel } from "#stories/write/historyLead";
import {
  block,
  EDITED_AT,
  evidence,
  evidenceMap,
  foldHistory,
  gatePass,
  passContext,
  sentence,
  titleBlock,
  utc,
  words,
} from "#stories/write/testFixtures";
import { StoryPass } from "#stories/write/types";
import { validateUpdate } from "#stories/write/validate/index";
import { eraProblems } from "./eraChecks.ts";
import { eraFoldOps, historyEras } from "./eras.ts";

const day = (iso: string) => utc(`${iso}T00:00:00.000Z`);

const historyDateLead = (at: ReturnType<typeof day>) =>
  historyLead(historyPeriodLabel({ level: "day", start: at }));

const entryText = (blockId: string, iso: string) =>
  `${historyDateLead(day(iso))}The team shipped ${blockId}.`;

const led = (blockId: string, lead: string, overrides: Partial<StoryBlockView> = {}) =>
  block(blockId, {
    region: "history",
    sentences: [{ text: `${lead}The team shipped ${blockId}.`, cites: [`a_${blockId}`] }],
    ...overrides,
  });

const entry = (blockId: string, iso: string, overrides: Partial<StoryBlockView> = {}) =>
  led(blockId, historyDateLead(day(iso)), overrides);

const contextOf = (entries: ReadonlyArray<StoryBlockView>): StoryPassContext =>
  passContext({
    blocks: [titleBlock, ...entries],
    evidence: evidenceMap(
      Array.flatMap(entries, ({ sentences }) =>
        Array.flatMap(sentences, ({ cites }) => Array.map(cites, (key) => evidence(key))),
      ),
    ),
  });

const NO_DEAD = HashSet.empty<string>();

const shape = (eras: ReadonlyArray<HistoryEra>) =>
  Array.map(eras, ({ key, label, entries, cites }) => ({
    key,
    label,
    blockIds: Array.map(entries, ({ blockId }) => blockId),
    cites,
  }));

describe("historyEras", () => {
  it("folds entries older than 30 days into months and older than 120 days into quarters", () => {
    const ctx = contextOf([
      entry("h1", "2026-05-10"),
      entry("h2", "2026-06-02"),
      entry("h6", "2026-08-10"),
      entry("h3", "2026-09-01"),
      entry("h4", "2026-09-15"),
      entry("h5", "2026-10-20"),
    ]);

    expect(shape(historyEras({ ctx, dead: NO_DEAD }))).toStrictEqual([
      { key: "era1", label: "Q2 2026", blockIds: ["h1", "h2"], cites: ["a_h1", "a_h2"] },
      { key: "era2", label: "Sep 2026", blockIds: ["h3", "h4"], cites: ["a_h3", "a_h4"] },
    ]);
  });

  it("leaves entries a person wrote or edited where they are", () => {
    const ctx = contextOf([
      entry("h3", "2026-09-01"),
      entry("h4", "2026-09-10", { lastHumanEditAt: Option.some(EDITED_AT) }),
      entry("h8", "2026-09-12", { owner: "person" }),
      entry("h7", "2026-09-20"),
    ]);
    const eras = historyEras({ ctx, dead: NO_DEAD });
    const ops = eraFoldOps(eras, {
      eras: [{ era: "era1", sentences: [sentence("The team shipped twice.", "a_h3")] }],
    });
    const checked = validateUpdate(ctx, {
      ops,
      summary: "Folded older History into one entry per period.",
    });

    expect(shape(eras)).toStrictEqual([
      { key: "era1", label: "Sep 2026", blockIds: ["h3", "h7"], cites: ["a_h3", "a_h7"] },
    ]);
    expect(checked.ops).toStrictEqual(ops);
    expect(checked.drops).toStrictEqual([]);
    expect(Array.filter(checked.problems, ({ kind }) => kind !== "voice")).toStrictEqual([]);
  });

  it("coarsens the eras until History holds at most 10 entries", () => {
    const dates = [
      "2026-07-10",
      "2026-08-10",
      "2026-09-10",
      "2026-10-01",
      "2026-10-02",
      "2026-10-03",
      "2026-10-04",
      "2026-10-05",
      "2026-10-06",
      "2026-10-07",
      "2026-10-08",
    ];
    const ctx = contextOf(Array.map(dates, (iso, index) => entry(`h${index + 1}`, iso)));

    expect(
      Array.map(historyEras({ ctx, dead: NO_DEAD }), ({ label, entries }) => ({
        label,
        blockIds: Array.map(entries, ({ blockId }) => blockId),
      })),
    ).toStrictEqual([{ label: "Q3 2026", blockIds: ["h1", "h2", "h3"] }]);
  });

  it("refolds older eras with entries of their period, and never squeezes a quarter into a month", () => {
    const ctx = contextOf([
      entry("d1", "2026-04-15"),
      led("q2", "Q2 2026: "),
      entry("d2", "2026-08-10"),
      led("m8", "Aug 2026: "),
    ]);

    expect(shape(historyEras({ ctx, dead: NO_DEAD }))).toStrictEqual([
      { key: "era1", label: "Q2 2026", blockIds: ["d1", "q2"], cites: ["a_d1", "a_q2"] },
      { key: "era2", label: "Aug 2026", blockIds: ["d2", "m8"], cites: ["a_d2", "a_m8"] },
    ]);
  });

  it("ages an era entry from the end of its period, so it waits for its newest content", () => {
    const ctx = contextOf([entry("d1", "2026-09-02"), led("m9", "Sep 2026: ")]);

    expect(historyEras({ ctx, dead: NO_DEAD })).toStrictEqual([]);
  });

  it("drops citations to sources that left the story and skips eras with none left", () => {
    const ctx = contextOf([
      entry("h1", "2026-05-10"),
      entry("h2", "2026-06-02"),
      entry("h3", "2026-09-01"),
      entry("h4", "2026-09-15"),
    ]);

    expect(shape(historyEras({ ctx, dead: HashSet.make("a_h1", "a_h2", "a_h4") }))).toStrictEqual([
      { key: "era1", label: "Sep 2026", blockIds: ["h3", "h4"], cites: ["a_h3"] },
    ]);
  });

  it("only folds the History of the pass's own gate", () => {
    const ctx = contextOf([entry("h3", "2026-09-01"), entry("h4", "2026-09-15")]);

    expect(historyEras({ ctx: { ...ctx, pass: gatePass }, dead: NO_DEAD })).toStrictEqual([]);
  });
});

describe("the era's dates", () => {
  it("stores the period the folded entry covers as data and keeps the date out of its text", () => {
    const read = {
      doc: storyDocJson(
        "Launch",
        paragraph("h3", text(entryText("h3", "2026-09-01"))),
        paragraph("h4", text(entryText("h4", "2026-09-15"))),
      ),
      blocks: Array.map(
        ["h3", "h4"],
        (blockId): StoryReadBlock => ({
          blockId,
          hash: `hash_${blockId}`,
          gate: null,
          origin: null,
          region: "history",
        }),
      ),
      coreSeq: 1,
    };
    const ctx = { ...contextOf([entry("h3", "2026-09-01"), entry("h4", "2026-09-15")]), read };
    const [op] = eraFoldOps(historyEras({ ctx, dead: NO_DEAD }), {
      eras: [{ era: "era1", sentences: [sentence("The team shipped twice.", "a_h3")] }],
    });
    const compiled = compileOp({ ctx, at: { index: 0, op }, chart: Option.none() });

    expect(
      Either.map(compiled, ({ primary }) =>
        Array.map(primary, (step) =>
          step._tag === "replaceBlock"
            ? {
                at: step.block.attrs?.[STORY_HISTORY_AT_ATTR],
                until: step.block.attrs?.[STORY_HISTORY_UNTIL_ATTR],
                first: step.block.content?.[0]?.text,
              }
            : null,
        ),
      ),
    ).toStrictEqual(
      Either.right([{ at: "2026-09-01", until: "2026-09-30", first: "The team shipped twice." }]),
    );
  });
});

describe("eraProblems", () => {
  const ctx = contextOf([
    entry("h3", "2026-09-01"),
    entry("h4", "2026-09-15"),
    entry("h5", "2026-08-01"),
    entry("h6", "2026-08-20"),
  ]);
  const eras = historyEras({ ctx, dead: NO_DEAD });

  it("accepts one cited entry per era", () => {
    expect(
      eraProblems(eras)({
        eras: [
          { era: "era1", sentences: [sentence("The team planned the beta.", "a_h5")] },
          { era: "era2", sentences: [sentence("The beta shipped.", "a_h3")] },
        ],
      }),
    ).toStrictEqual([]);
  });

  it("asks for missing eras, listed cites, at most 3 keys and at most 30 words", () => {
    const long = Array.join(
      Array.makeBy(31, (index) => `word${index}`),
      " ",
    );

    expect(
      eraProblems(eras)({
        eras: [
          {
            era: "era1",
            sentences: [sentence(`${long}.`, "a_h5", "a_h6", "a_h3", "a_h4")],
          },
        ],
      }),
    ).toStrictEqual([
      "Write one entry for era2.",
      "era1 has 31 words; keep it to 30.",
      "era1 cites 4 keys; cite at most 3.",
      "a_h3 isn't in era1's cite list. Cite only a_h5, a_h6.",
      "a_h4 isn't in era1's cite list. Cite only a_h5, a_h6.",
    ]);
  });

  it("asks to split a text that holds two sentences, so the fold isn't dropped later", () => {
    expect(
      eraProblems(eras)({
        eras: [
          {
            era: "era1",
            sentences: [sentence("The team planned the beta. It shipped in full.", "a_h5")],
          },
          { era: "era2", sentences: [sentence("The beta shipped.", "a_h3")] },
        ],
      }),
    ).toStrictEqual([
      '"The team planned the beta. It shipped in full." in era1 holds more than one sentence. Give each sentence its own entry in sentences.',
    ]);
  });
});

describe("historyEras for a reader set", () => {
  const CHAT = agentChatStoryGate("chat_1");
  const MEMBER = memberStoryGate("member_a");
  const READERS = StoryPass.Readers({ gates: [CHAT, MEMBER] });
  const gatedEntry = (blockId: string, iso: string, gate: StoryGate) =>
    entry(blockId, iso, { gate });
  const ctx = passContext({
    pass: READERS,
    covered: (gate) => gate === null || gate === CHAT || gate === MEMBER,
    blocks: [
      titleBlock,
      gatedEntry("h1", "2026-09-01", CHAT),
      gatedEntry("h2", "2026-09-15", CHAT),
      gatedEntry("h3", "2026-09-03", MEMBER),
      gatedEntry("h4", "2026-09-18", MEMBER),
      entry("h5", "2026-09-10"),
    ],
    evidence: evidenceMap([
      evidence("a_h1", { gate: CHAT }),
      evidence("a_h2", { gate: CHAT }),
      evidence("a_h3", { gate: MEMBER }),
      evidence("a_h4", { gate: MEMBER }),
      evidence("a_h5"),
    ]),
  });

  it("folds each gate's entries into its own era and never across gates", () => {
    expect(shape(historyEras({ ctx, dead: NO_DEAD }))).toStrictEqual([
      { key: "era1", label: "Sep 2026", blockIds: ["h1", "h2"], cites: ["a_h1", "a_h2"] },
      { key: "era2", label: "Sep 2026", blockIds: ["h3", "h4"], cites: ["a_h3", "a_h4"] },
    ]);
  });

  it("writes each era as one place's fold that passes the writer's checks", () => {
    const ops = eraFoldOps(historyEras({ ctx, dead: NO_DEAD }), {
      eras: [
        { era: "era1", sentences: [sentence("The chat work shipped twice.", "a_h1")] },
        { era: "era2", sentences: [sentence("Ana's own work shipped twice.", "a_h3")] },
      ],
    });
    const checked = validateUpdate(ctx, { ops, summary: "Folded older History." });

    expect(checked.ops).toStrictEqual(ops);
    expect(
      Array.filter(checked.problems, ({ kind }) =>
        Array.contains(["mixedGates", "otherGateOnly", "privateBudget"], kind),
      ),
    ).toStrictEqual([]);
  });

  it("only lets distill shrink a reader set's private text once it's at the budget", () => {
    const atBudget = passContext({
      ...ctx,
      blocks: [
        titleBlock,
        block("s1", {
          gate: CHAT,
          kind: "privateSection",
          sentences: [{ text: words(70), cites: ["a_h1"] }],
        }),
        block("s2", {
          gate: CHAT,
          kind: "privateSection",
          sentences: [{ text: words(60), cites: ["a_h1"] }],
        }),
        block("h1", {
          region: "history",
          gate: CHAT,
          sentences: [{ text: words(10), cites: ["a_h1"] }],
        }),
        block("h2", {
          region: "history",
          gate: CHAT,
          sentences: [{ text: words(10), cites: ["a_h2"] }],
        }),
      ],
    });
    const fold = (count: number) =>
      foldHistory(["h1", "h2"], { sentences: [sentence(words(count), "a_h1")] });
    const kinds = (count: number) =>
      Array.map(
        validateUpdate(atBudget, { ops: [fold(count)], summary: "Folded older History." }).problems,
        ({ kind }) => kind,
      );

    expect(kinds(25)).toContain("privateBudget");
    expect(kinds(8)).not.toContain("privateBudget");
  });
});
