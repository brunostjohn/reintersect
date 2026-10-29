import { describe, expect, it } from "@effect/vitest";
import { Array } from "effect";
import {
  addHistory,
  evidenceChart,
  indexed,
  insertChart,
  insertMessageRun,
  insertSection,
  paragraph,
  retitle,
  sentence,
  setStatus,
  submitted,
} from "#stories/write/testFixtures";
import { finalizeVoice, voiceProblems } from "./voice.ts";

const summary = (
  problems: ReadonlyArray<{ readonly kind: string; readonly opIndex: number | null }>,
) => Array.map(problems, ({ kind, opIndex }) => [opIndex, kind]);

const history = (text: string) => addHistory({ sentences: [sentence(text, "e1")] });

describe("voice and people's own words", () => {
  it("never flags or scrubs the words inside a quote, which belong to the person quoted", () => {
    const ops = [history('Kai wrote "we leverage the cache — it works".')];

    expect(voiceProblems(submitted(ops), indexed(...ops))).toStrictEqual([]);
    expect(finalizeVoice(submitted(ops)).ops).toStrictEqual(ops);
  });

  it("still checks the narration around a quote", () => {
    const ops = [history('Kai wrote "the cache works" — again.')];

    expect(summary(voiceProblems(submitted(ops), indexed(...ops)))).toStrictEqual([[0, "voice"]]);
  });

  it("leaves a run's narration and heading to the same rules", () => {
    const run = insertMessageRun("title", {
      heading: "Timing — again",
      narration: sentence("The team settled on Friday.", "e6"),
    });

    expect(summary(voiceProblems(submitted([run]), indexed(run)))).toStrictEqual([[0, "voice"]]);
    expect(finalizeVoice(submitted([run])).ops).toStrictEqual([
      { ...run, heading: "Timing, again" },
    ]);
  });
});

describe("voiceProblems", () => {
  it("accepts plain sentences", () => {
    const ops = [history("The launch moved to Friday.")];

    expect(voiceProblems(submitted(ops), indexed(...ops))).toStrictEqual([]);
  });

  it("feeds each violation back as a repair problem for its op", () => {
    const ops = [
      history("The launch moved — again."),
      history("We will leverage the cache."),
      history("The launch moved \u{1F680}."),
    ];
    const problems = voiceProblems(submitted(ops), indexed(...ops));

    expect(summary(problems)).toStrictEqual([
      [0, "voice"],
      [1, "voice"],
      [2, "voice"],
    ]);
    expect(problems[0]?.message).toContain("Replace every dash used as punctuation");
    expect(problems[1]?.message).toContain("stock AI words");
    expect(problems[2]?.message).toContain("fewer emoji");
  });

  it("checks headings, titles and the summary as well", () => {
    const ops = [
      insertSection("title", { heading: "Pricing — next steps" }),
      retitle({ title: "Robust launch" }),
    ];

    expect(
      summary(voiceProblems(submitted(ops, "Moved the launch — again."), indexed(...ops))),
    ).toStrictEqual([
      [0, "voice"],
      [1, "voice"],
      [null, "voice"],
    ]);
  });
});

describe("finalizeVoice", () => {
  it("scrubs dashes from every sentence, heading, title, why and the summary", () => {
    const finalized = finalizeVoice(
      submitted(
        [
          insertSection("title", {
            heading: "Pricing — next",
            paragraphs: [paragraph(sentence("Plans start low — for now.", "e1"))],
          }),
          setStatus({
            whereStands: sentence("Building — slowly.", "e2"),
            why: "It moved — finally.",
          }),
          retitle({ title: "Launch — v3" }),
        ],
        "Moved the launch — again.",
      ),
    );

    expect(finalized.summary).toBe("Moved the launch, again.");
    expect(finalized.ops).toMatchObject([
      {
        heading: "Pricing, next",
        paragraphs: [{ sentences: [{ text: "Plans start low, for now.", cite: ["e1"] }] }],
      },
      { whereStands: { text: "Building, slowly.", cite: ["e2"] }, why: "It moved, finally." },
      { title: "Launch, v3" },
    ]);
  });

  it("scrubs a chart's title and point labels", () => {
    const finalized = finalizeVoice(
      submitted([
        insertChart("title", {
          title: sentence("Signups \u2014 by week.", "e1"),
          data: evidenceChart(
            [
              { label: "Oct 1\u20137", value: 1 },
              { label: "Oct 8\u201314", value: 2 },
            ],
            "e1",
          ),
        }),
      ]),
    );

    expect(finalized.ops).toMatchObject([
      {
        title: { text: "Signups, by week." },
        data: {
          points: [
            { label: "Oct 1-7", value: 1 },
            { label: "Oct 8-14", value: 2 },
          ],
        },
      },
    ]);
  });
});
