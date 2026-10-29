import type { StoryGate } from "@reintersect/effect/schema";
import type { StoryOp, StorySentence } from "#stories/write/contract";
import { describe, expect, it } from "@effect/vitest";
import { agentChatStoryGate, memberStoryGate } from "@reintersect/effect/schema";
import { Array } from "effect";
import {
  addGatedNowSentence,
  addHistory,
  block,
  deleteBlock,
  evidence,
  evidenceMap,
  foldHistory,
  indexed,
  insertChart,
  insertMessageRun,
  insertSection,
  PAIR_GATE,
  paragraph,
  passContext,
  QUOTABLE_EVIDENCE,
  reviseBlock,
  sentence,
  submitted,
  titleBlock,
} from "#stories/write/testFixtures";
import { StoryPass } from "#stories/write/types";
import { validateUpdate } from "./index.ts";
import { ownGateProblems } from "./ownGate.ts";

const MEMBER_GATE = memberStoryGate("member_a");

const SHARED_DM = "e8";

const OWN_SESSION = "e9";

const EVIDENCE = evidenceMap([
  evidence("e1"),
  ...QUOTABLE_EVIDENCE,
  evidence(OWN_SESSION, {
    kind: "codingSession",
    provenance: { kind: "coding_session", ref: "coding_9", quote: null },
    gate: MEMBER_GATE,
    excerpt: "acme/app on trial-paywall: the paywall now waits for the first summary.",
  }),
  evidence("a1"),
  evidence("a2", { gate: PAIR_GATE }),
]);

const gateContext = (gate: StoryGate) =>
  passContext({
    pass: StoryPass.Gate({ gate }),
    covered: (each) => each === null || each === gate || each === PAIR_GATE,
    evidence: EVIDENCE,
    blocks: [
      titleBlock,
      block("h1", { region: "history", gate, sentences: [{ text: "Older.", cites: ["a1"] }] }),
      block("h2", { region: "history", gate, sentences: [{ text: "Old.", cites: ["a1"] }] }),
      block("s1", { gate, kind: "privateSection" }),
    ],
  });

const MEMBER_PASS = gateContext(MEMBER_GATE);

const PAIR_PASS = gateContext(PAIR_GATE);

const SHARED_ONLY = sentence("Ana and Kai want value before billing.", SHARED_DM);

const kinds = (problems: ReadonlyArray<{ readonly kind: string }>) =>
  Array.map(problems, ({ kind }) => kind);

const opsWith = (pick: StorySentence): ReadonlyArray<StoryOp> => [
  addGatedNowSentence({ sentence: pick }),
  addHistory({ sentences: [pick] }),
  foldHistory(["h1", "h2"], { sentences: [pick] }),
  reviseBlock("s1", { paragraphs: [paragraph(pick)] }),
  insertSection("title", { paragraphs: [paragraph(pick)] }),
  insertChart("title", { title: pick }),
];

describe("ownGateProblems", () => {
  it("refuses every kind of sentence a member pass writes from the pair's DM alone", () => {
    const problems = ownGateProblems(MEMBER_PASS, indexed(...opsWith(SHARED_ONLY)));

    expect(Array.map(problems, ({ kind, opIndex }) => [opIndex, kind])).toStrictEqual([
      [0, "otherGateOnly"],
      [1, "otherGateOnly"],
      [2, "otherGateOnly"],
      [3, "otherGateOnly"],
      [4, "otherGateOnly"],
      [5, "otherGateOnly"],
    ]);
  });

  it("accepts member evidence with the pair's DM and everyone's material as support", () => {
    const supported = sentence(
      "Ana moved the paywall after the first summary, as she and Kai agreed.",
      OWN_SESSION,
      SHARED_DM,
      "a2",
      "e1",
    );

    expect(ownGateProblems(MEMBER_PASS, indexed(...opsWith(supported)))).toStrictEqual([]);
  });

  it("refuses a sentence that rests only on material everyone can see", () => {
    expect(
      kinds(
        ownGateProblems(
          MEMBER_PASS,
          indexed(addHistory({ sentences: [sentence("The trial starts on day one.", "e1")] })),
        ),
      ),
    ).toStrictEqual(["otherGateOnly"]);
  });

  it("lets the pair pass write from its own DM", () => {
    expect(ownGateProblems(PAIR_PASS, indexed(...opsWith(SHARED_ONLY)))).toStrictEqual([]);
  });

  it("refuses a member pass run that quotes the pair's DM, even with an own narration cite", () => {
    const run = insertMessageRun("title", {
      narration: sentence("Ana moved the paywall after the first summary.", OWN_SESSION, SHARED_DM),
      messages: [SHARED_DM],
    });

    expect(kinds(ownGateProblems(MEMBER_PASS, indexed(run)))).toStrictEqual(["otherGateOnly"]);
    expect(
      ownGateProblems(
        PAIR_PASS,
        indexed({ ...run, narration: sentence("Kai thinks Friday is tight.", SHARED_DM) }),
      ),
    ).toStrictEqual([]);
  });

  it("leaves unknown keys, uncited sentences and deletions to the other checks", () => {
    expect(
      ownGateProblems(
        MEMBER_PASS,
        indexed(
          addHistory({ sentences: [sentence("The launch moved.", "e99")] }),
          addHistory({ sentences: [sentence("The launch moved.")] }),
          deleteBlock("s1"),
        ),
      ),
    ).toStrictEqual([]);
  });

  it("leaves the audience pass unchanged", () => {
    const audience = passContext({
      covered: (gate) => gate === null || gate === PAIR_GATE,
      evidence: EVIDENCE,
    });

    expect(
      ownGateProblems(
        audience,
        indexed(
          addHistory({ sentences: [sentence("The trial starts on day one.", "e1")] }),
          addHistory({ sentences: [SHARED_ONLY] }),
        ),
      ),
    ).toStrictEqual([]);
  });
});

describe("validateUpdate in a gate pass", () => {
  it("drops the sentence the member pass took from the pair's DM and keeps the supported one", () => {
    const own = addHistory({
      sentences: [sentence("Ana moved the paywall after the first summary.", OWN_SESSION, "e8")],
    });
    const result = validateUpdate(
      MEMBER_PASS,
      submitted([addGatedNowSentence({ sentence: SHARED_ONLY }), own]),
    );

    expect(Array.map(result.problems, ({ kind, opIndex }) => [opIndex, kind])).toStrictEqual([
      [0, "otherGateOnly"],
    ]);
    expect(result.ops).toStrictEqual([own]);
  });
});

describe("ownGateProblems in a reader-set pass", () => {
  const CHAT_GATE = agentChatStoryGate("chat_9");
  const readers = passContext({
    pass: StoryPass.Readers({ gates: [CHAT_GATE, MEMBER_GATE] }),
    covered: (gate) =>
      gate === null || gate === CHAT_GATE || gate === MEMBER_GATE || gate === PAIR_GATE,
    evidence: evidenceMap([
      ...EVIDENCE.values(),
      evidence("e10", {
        kind: "agentAnswer",
        provenance: { kind: "agent_message", ref: "answer_10", quote: null },
        gate: CHAT_GATE,
        excerpt: "The paywall copy should lead with the free trial.",
      }),
    ]),
    blocks: [
      titleBlock,
      block("h1", { region: "history", gate: CHAT_GATE, sentences: [{ text: "Old.", cites: [] }] }),
      block("h2", {
        region: "history",
        gate: MEMBER_GATE,
        sentences: [{ text: "Older.", cites: [] }],
      }),
    ],
  });
  const problems = (...ops: ReadonlyArray<StoryOp>) =>
    Array.map(ownGateProblems(readers, indexed(...ops)), ({ kind, opIndex }) => [opIndex, kind]);

  it("refuses a sentence that cites two of the pass's places", () => {
    expect(
      problems(
        addHistory({ sentences: [sentence("Ana moved the paywall copy.", "e10", OWN_SESSION)] }),
      ),
    ).toStrictEqual([[0, "mixedGates"]]);
  });

  it("refuses an op whose sentences rest on different places, and a fold across places", () => {
    expect(
      problems(
        insertSection("title", {
          paragraphs: [
            paragraph(
              sentence("The copy leads with the trial.", "e10"),
              sentence("The paywall moved.", OWN_SESSION),
            ),
          ],
        }),
        foldHistory(["h1", "h2"], { sentences: [sentence("Ana reworked the trial.", "e10")] }),
      ),
    ).toStrictEqual([
      [0, "mixedGates"],
      [1, "mixedGates"],
    ]);
  });

  it("accepts one place per sentence and op, with wider material as support", () => {
    expect(
      problems(
        addHistory({
          sentences: [sentence("Ana's copy leads with the trial, as agreed.", "e10", SHARED_DM)],
        }),
        addGatedNowSentence({
          sentence: sentence("The paywall waits for a summary.", OWN_SESSION, "e1"),
        }),
      ),
    ).toStrictEqual([]);
  });
});
