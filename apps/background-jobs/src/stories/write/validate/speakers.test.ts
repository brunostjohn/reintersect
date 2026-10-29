import { describe, expect, it } from "@effect/vitest";
import { Array, Option } from "effect";
import { memoMessageSpeakers } from "#stories/voice/memoSpeakers";
import {
  MEMO_UPLOAD_ID,
  memoMessageContent,
  memoPerson,
  memoSegment,
  memoSpeakerRow,
  storyMemoRow,
} from "#stories/voice/testFixtures";
import {
  addHistory,
  DEFAULT_EVIDENCE,
  evidence,
  evidenceMap,
  indexed,
  passContext,
  sentence,
  submitted,
} from "#stories/write/testFixtures";
import { validateUpdate } from "./index.ts";
import { speakerProblems } from "./speakers.ts";

const CALL_EVIDENCE = evidenceMap([
  ...DEFAULT_EVIDENCE,
  evidence("e8", {
    kind: "callSegment",
    authorMemberId: null,
    excerpt: "Fabia Rossi (probably): Friday works for the launch.",
    speakers: [
      {
        name: "Fabia Rossi",
        personId: "person_fabia",
        credit: "probable",
        labeledAt: Option.none(),
      },
    ],
  }),
  evidence("e9", {
    kind: "callSegment",
    authorMemberId: null,
    excerpt: "Voice 2: Ship it.",
    speakers: [{ name: "Voice 2", personId: null, credit: "unknown", labeledAt: Option.none() }],
  }),
]);

const ctx = passContext({ evidence: CALL_EVIDENCE });

const problemsFor = (text: string, ...cite: ReadonlyArray<string>) =>
  speakerProblems(ctx, indexed(addHistory({ sentences: [sentence(text, ...cite)] })));

describe("speakerProblems", () => {
  it("rejects a sentence that credits a guessed voice without probably, naming the line and person", () => {
    const problems = problemsFor("Fabia said Friday works for the launch.", "e8");

    expect(Array.map(problems, ({ kind, opIndex }) => ({ kind, opIndex }))).toStrictEqual([
      { kind: "probableCredit", opIndex: 0 },
    ]);
    expect(problems[0]?.message).toContain("e8");
    expect(problems[0]?.message).toContain('"probably Fabia Rossi"');
  });

  it("accepts the same credit with probably", () => {
    expect(problemsFor("Probably Fabia said Friday works for the launch.", "e8")).toStrictEqual([]);
  });

  it("never credits an unknown voice by name", () => {
    expect(
      Array.map(problemsFor("Voice 2 wants to ship.", "e9"), ({ kind }) => kind),
    ).toStrictEqual(["unnamedVoiceCredit"]);
    expect(problemsFor("Someone on the call wants to ship.", "e9")).toStrictEqual([]);
  });

  it("drops the op once validation fails, like other violations", () => {
    const checked = validateUpdate(
      ctx,
      submitted([addHistory({ sentences: [sentence("Fabia said Friday works.", "e8")] })]),
    );

    expect(checked.ops).toStrictEqual([]);
    expect(Array.map(checked.problems, ({ kind }) => kind)).toContain("probableCredit");
  });
});

const MEMO_EVIDENCE = evidenceMap([
  ...DEFAULT_EVIDENCE,
  evidence("e8", {
    provenance: { kind: "reply", ref: "comment_memo", quote: null },
    excerpt:
      "Sam Lee (probably): Forty is the floor. Kai Ng: Procurement signs Thursday. Voice 3: Agreed.",
    speakers: memoMessageSpeakers({
      content: memoMessageContent(MEMO_UPLOAD_ID),
      memos: [
        storyMemoRow({
          segments: [
            memoSegment(
              memoSpeakerRow({ resolution: "auto", person: memoPerson("person_sam", "Sam Lee") }),
            ),
            memoSegment(
              memoSpeakerRow({
                index: 1,
                resolution: "labeled",
                person: memoPerson("person_kai", "Kai Ng"),
              }),
              "Procurement signs Thursday.",
            ),
            memoSegment(memoSpeakerRow({ index: 2, resolution: "unknown" }), "Agreed."),
          ],
        }),
      ],
    }),
  }),
]);

const memoProblemKinds = (text: string) =>
  Array.map(
    speakerProblems(
      passContext({ evidence: MEMO_EVIDENCE }),
      indexed(addHistory({ sentences: [sentence(text, "e8")] })),
    ),
    ({ kind }) => kind,
  );

describe("speakerProblems on a voice memo message", () => {
  it("rejects a sentence that credits the memo's guessed voice without probably", () => {
    expect(memoProblemKinds("Sam set forty as the floor.")).toStrictEqual(["probableCredit"]);
    expect(memoProblemKinds("Probably Sam set forty as the floor.")).toStrictEqual([]);
  });

  it("accepts a credit to a voice someone labeled", () => {
    expect(memoProblemKinds("Kai said procurement signs Thursday.")).toStrictEqual([]);
  });

  it("never credits the memo's unnamed voice by name", () => {
    expect(memoProblemKinds("Voice 3 agreed.")).toStrictEqual(["unnamedVoiceCredit"]);
    expect(memoProblemKinds("Someone in the memo agreed.")).toStrictEqual([]);
  });
});
