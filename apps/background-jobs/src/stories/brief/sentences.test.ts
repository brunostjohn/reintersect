import type { StoryBriefSection, StoryGate } from "@reintersect/effect/schema";
import type { StoryBriefModelOutput } from "./prompt.ts";
import type { StoryBriefHandles } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { circleStoryGate, pairStoryGate } from "@reintersect/effect/schema";
import { Array, HashMap, HashSet } from "effect";
import {
  draftBriefSentences,
  sentencesReadableBy,
  sentencesVisibleTo,
  storyBriefProblems,
} from "./sentences.ts";
import { distinctWording } from "./wording.ts";

type ModelSection = StoryBriefModelOutput["sections"][number];

type ModelSentence = ModelSection["sentences"][number];

const LEADS = circleStoryGate("circle-leads");

const FINANCE = circleStoryGate("circle-finance");

const PAIR = pairStoryGate("member-grace", "member-lena");

const DISCOUNT_LINE = "Finance wants a fifteen percent annual discount for Acme.";

const MIXED_LINE = "Pricing waits on the board vote and the Acme legal sign-off.";

const PRICING_SHOWN = [FINANCE, LEADS, PAIR];

const HANDLES: StoryBriefHandles = {
  stories: HashMap.make(
    ["s1", { id: "story-pricing", title: "Pricing", gates: [], shownGates: PRICING_SHOWN }],
    ["s2", { id: "story-launch", title: "Launch", gates: [LEADS], shownGates: [LEADS] }],
  ),
  evidence: HashMap.make(
    [
      "e1",
      {
        ref: { kind: "decision" as const, id: "decision-annual" },
        storyIds: HashSet.make("story-pricing"),
        gates: [],
      },
    ],
    [
      "e2",
      {
        ref: { kind: "call" as const, id: "call-launch" },
        storyIds: HashSet.make("story-launch"),
        gates: [],
      },
    ],
    [
      "e3",
      {
        ref: { kind: "conversation" as const, id: "post-dm" },
        storyIds: HashSet.make("story-pricing"),
        gates: [PAIR],
      },
    ],
  ),
  lines: HashMap.make(
    ["n1", { storyIds: HashSet.make("story-pricing"), gates: [FINANCE] }],
    ["n2", { storyIds: HashSet.make("story-pricing"), gates: [FINANCE, LEADS] }],
  ),
  wording: distinctWording({
    gated: [
      { handle: "n1", gates: [FINANCE], text: DISCOUNT_LINE },
      { handle: "n2", gates: [FINANCE, LEADS], text: MIXED_LINE },
    ],
    open: ["Annual plans are agreed."],
  }),
};

const passesOnly =
  (...gates: ReadonlyArray<StoryGate>) =>
  (gate: StoryGate) =>
    Array.contains(gates, gate);

const sentence = (text: string, patch: Partial<ModelSentence> = {}): ModelSentence => ({
  text,
  stories: ["s1"],
  evidence: [],
  ...patch,
});

const section = (
  kind: StoryBriefSection,
  ...sentences: ReadonlyArray<ModelSentence>
): ModelSection => ({ kind, sentences });

const brief = (...sections: ReadonlyArray<ModelSection>): StoryBriefModelOutput => ({ sections });

const stored = (text: string, storyId: string, accessGates: ReadonlyArray<StoryGate> = []) => ({
  section: "direction" as const,
  text,
  storyIds: [storyId],
  sources: [{ kind: "story" as const, id: storyId }],
  gates: [],
  accessGates,
});

const accessGatesOf = (text: string, patch: Partial<ModelSentence> = {}) =>
  Array.map(
    draftBriefSentences(HANDLES, brief(section("direction", sentence(text, patch)))),
    ({ accessGates }) => accessGates,
  );

const gatesOf = (text: string, patch: Partial<ModelSentence> = {}) =>
  Array.map(
    draftBriefSentences(HANDLES, brief(section("direction", sentence(text, patch)))),
    ({ gates }) => gates,
  );

describe("storyBriefProblems", () => {
  it("accepts cited sentences grouped into sections, and an empty brief", () => {
    expect(
      storyBriefProblems(HANDLES)(
        brief(
          section("direction", sentence("Pricing and the launch point at one date.")),
          section("waiting", sentence("Annual plans wait on finance.", { evidence: ["e1"] })),
        ),
      ),
    ).toStrictEqual([]);
    expect(storyBriefProblems(HANDLES)(brief())).toStrictEqual([]);
  });

  it("flags unknown ids, evidence from another story, missing stories and dashes", () => {
    const problems = storyBriefProblems(HANDLES)(
      brief(
        section(
          "converging",
          sentence("Pricing settled — finally.", { evidence: ["e2", "e9"] }),
          sentence("The launch slipped.", { stories: [] }),
          sentence("Someone mentioned it.", { stories: ["s7"] }),
        ),
      ),
    );

    expect(problems).toStrictEqual([
      "Sentence 1 of the converging section cites e2, which belongs to a story the sentence doesn't list.",
      "Sentence 1 of the converging section cites e9, which isn't an evidence id.",
      expect.stringContaining("Sentence 1 of the converging section: "),
      "Sentence 2 of the converging section doesn't list a story. Put the id of every story it draws on in stories.",
      "Sentence 3 of the converging section lists s7, which isn't a story id.",
    ]);
  });

  it("accepts a private Now line's id as evidence only for the story it belongs to", () => {
    expect(
      storyBriefProblems(HANDLES)(
        brief(
          section(
            "waiting",
            sentence("Pricing waits on Finance.", { evidence: ["n1"] }),
            sentence("Launch waits on Finance.", { stories: ["s2"], evidence: ["n1"] }),
          ),
        ),
      ),
    ).toStrictEqual([
      "Sentence 2 of the waiting section cites n1, which belongs to a story the sentence doesn't list.",
    ]);
  });

  it("flags a sentence over thirty words", () => {
    const long = Array.join(Array.replicate("word", 31), " ");

    expect(storyBriefProblems(HANDLES)(brief(section("next", sentence(long))))).toStrictEqual([
      "Sentence 1 of the next section is too long. Keep it to 30 words or fewer.",
    ]);
  });

  it("flags a repeated, empty or overfull section", () => {
    const four = Array.makeBy(4, (index) => sentence(`Pricing moved ${index}.`));

    expect(
      storyBriefProblems(HANDLES)(
        brief(
          section("direction", sentence("Pricing points at the launch.")),
          section("direction", sentence("The launch points at pricing.")),
          section("waiting"),
          section("next", ...four),
        ),
      ),
    ).toStrictEqual([
      "The direction section appears more than once. Use each kind once at most.",
      "The waiting section has no sentences. Leave it out instead.",
      "The next section has more than 3 sentences.",
    ]);
  });

  it("leaves reused private wording and missing titles to the repair-only notes", () => {
    expect(
      storyBriefProblems(HANDLES)(
        brief(
          section(
            "waiting",
            sentence("Pricing waits because Finance wants a fifteen percent annual discount."),
            sentence("Annual plans are agreed.", { stories: ["s2"] }),
          ),
        ),
      ),
    ).toStrictEqual([]);
  });
});

describe("draftBriefSentences", () => {
  it("turns handles into story mentions and openable sources, stories first", () => {
    expect(
      draftBriefSentences(
        HANDLES,
        brief(
          section(
            "converging",
            sentence(" Pricing settled on annual plans. ", {
              stories: ["s1", "s1"],
              evidence: ["e1"],
            }),
          ),
        ),
      ),
    ).toStrictEqual([
      {
        section: "converging",
        text: "Pricing settled on annual plans.",
        storyIds: ["story-pricing"],
        sources: [
          { kind: "story", id: "story-pricing" },
          { kind: "decision", id: "decision-annual" },
        ],
        gates: [],
        accessGates: PRICING_SHOWN,
      },
    ]);
  });

  it("leaves a sentence about workspace stories unlocked, however private the rest of their material is", () => {
    expect(gatesOf("Pricing settled on annual plans.", { evidence: ["e1"] })).toStrictEqual([[]]);
  });

  it("locks a sentence with the audience of a gated story it lists", () => {
    expect(gatesOf("Launch moved to Friday.", { stories: ["s2"], evidence: ["e2"] })).toStrictEqual(
      [[LEADS]],
    );
  });

  it("locks a sentence with the gate of the private evidence and Now lines it cites", () => {
    expect(gatesOf("Pricing waits on Grace.", { evidence: ["e3"] })).toStrictEqual([[PAIR]]);
    expect(
      draftBriefSentences(
        HANDLES,
        brief(section("waiting", sentence("Pricing waits on Finance.", { evidence: ["n1"] }))),
      ),
    ).toStrictEqual([
      {
        section: "waiting",
        text: "Pricing waits on Finance.",
        storyIds: ["story-pricing"],
        sources: [{ kind: "story", id: "story-pricing" }],
        gates: [FINANCE],
        accessGates: PRICING_SHOWN,
      },
    ]);
    expect(
      gatesOf("Pricing and Launch both wait on Finance.", {
        stories: ["s2", "s1"],
        evidence: ["n1", "e3"],
      }),
    ).toStrictEqual([[FINANCE, LEADS, PAIR]]);
  });

  it("locks a sentence citing a Now line of mixed open and private runs with every one of its gates", () => {
    expect(gatesOf("Pricing waits on two approvals.", { evidence: ["n2"] })).toStrictEqual([
      [FINANCE, LEADS],
    ]);
    expect(
      gatesOf("Pricing still waits on the board vote and the Acme legal review."),
    ).toStrictEqual([[FINANCE, LEADS]]);
  });

  it("adds the gate of private wording a sentence still reuses without citing it", () => {
    expect(
      gatesOf("Pricing waits because Finance wants a fifteen percent annual discount."),
    ).toStrictEqual([[FINANCE]]);
    expect(gatesOf("Pricing waits because annual plans are agreed.")).toStrictEqual([[]]);
  });

  it("records every private gate its listed stories showed the model, whatever the lock says", () => {
    expect(accessGatesOf("Pricing settled on annual plans.", { evidence: ["e1"] })).toStrictEqual([
      PRICING_SHOWN,
    ]);
    expect(accessGatesOf("Launch moved to Friday.", { stories: ["s2"] })).toStrictEqual([[LEADS]]);
    expect(
      accessGatesOf("Launch waits because Finance wants a fifteen percent annual discount.", {
        stories: ["s2"],
      }),
    ).toStrictEqual([[FINANCE, LEADS]]);
  });

  it("orders sections by kind, keeps the first of a repeated kind and three sentences each", () => {
    const drafted = draftBriefSentences(
      HANDLES,
      brief(
        section("next", sentence("The launch comes next.")),
        section(
          "direction",
          ...Array.makeBy(4, (index) => sentence(`Pricing leads ${index} – again.`)),
        ),
        section("next", sentence("A second next.")),
      ),
    );

    expect(Array.map(drafted, ({ section: kind, text }) => [kind, text])).toStrictEqual([
      ["direction", "Pricing leads 0, again."],
      ["direction", "Pricing leads 1, again."],
      ["direction", "Pricing leads 2, again."],
      ["next", "The launch comes next."],
    ]);
  });

  it("drops evidence of stories the sentence doesn't name and sentences without a known story", () => {
    expect(
      draftBriefSentences(
        HANDLES,
        brief(
          section(
            "waiting",
            sentence("Pricing waits.", { evidence: ["e2"] }),
            sentence("Nobody knows.", { stories: ["s9"], evidence: ["e1"] }),
          ),
        ),
      ),
    ).toStrictEqual([
      {
        section: "waiting",
        text: "Pricing waits.",
        storyIds: ["story-pricing"],
        sources: [{ kind: "story", id: "story-pricing" }],
        gates: [],
        accessGates: PRICING_SHOWN,
      },
    ]);
  });

  it("writes nothing for an empty brief", () => {
    expect(draftBriefSentences(HANDLES, brief())).toStrictEqual([]);
  });
});

describe("sentencesReadableBy", () => {
  it("drops every sentence that cites a story or source the reader can't open, or cites nothing", () => {
    const sentences = [
      {
        ...stored("Pricing settled.", "story-pricing"),
        sources: [
          { kind: "story" as const, id: "story-pricing" },
          { kind: "decision" as const, id: "decision-annual" },
        ],
      },
      stored("The launch slipped.", "story-launch"),
      {
        ...stored("Pricing has a private call.", "story-pricing"),
        sources: [
          { kind: "story" as const, id: "story-pricing" },
          { kind: "call" as const, id: "call-private" },
        ],
      },
      { ...stored("Nothing backs this one.", "story-none"), storyIds: [], sources: [] },
    ];

    expect(
      sentencesReadableBy(
        sentences,
        HashSet.make("story:story-pricing", "decision:decision-annual"),
      ),
    ).toStrictEqual([sentences[0]]);
  });
});

describe("sentencesVisibleTo", () => {
  it("drops a sentence once its reader no longer passes a gate its material came from", () => {
    const sentences = [
      stored("Pricing settled.", "story-pricing"),
      stored("Legal flagged the Acme terms.", "story-pricing", [LEADS]),
      stored("Finance and Leads agreed on the discount.", "story-pricing", [FINANCE, LEADS]),
    ];
    const readable = HashSet.make("story:story-pricing");

    expect(
      sentencesVisibleTo({ sentences, readable, passes: passesOnly(FINANCE, LEADS) }),
    ).toStrictEqual(sentences);
    expect(sentencesVisibleTo({ sentences, readable, passes: passesOnly(FINANCE) })).toStrictEqual([
      sentences[0],
    ]);
    expect(
      sentencesVisibleTo({
        sentences,
        readable: HashSet.empty(),
        passes: passesOnly(FINANCE, LEADS),
      }),
    ).toStrictEqual([]);
  });

  it("decides who keeps a drafted sentence by its access gates, never by its lock", () => {
    const drafted = draftBriefSentences(
      HANDLES,
      brief(
        section(
          "waiting",
          sentence("Pricing settled on annual plans.", { evidence: ["e1"] }),
          sentence("Launch moved to Friday.", { stories: ["s2"] }),
        ),
      ),
    );
    const readable = HashSet.make(
      "story:story-pricing",
      "story:story-launch",
      "decision:decision-annual",
    );
    const keptFor = (...gates: ReadonlyArray<StoryGate>) =>
      Array.map(
        sentencesVisibleTo({ sentences: drafted, readable, passes: passesOnly(...gates) }),
        ({ text }) => text,
      );

    expect(Array.map(drafted, ({ gates }) => gates)).toStrictEqual([[], [LEADS]]);
    expect(keptFor(...PRICING_SHOWN)).toStrictEqual([
      "Pricing settled on annual plans.",
      "Launch moved to Friday.",
    ]);
    expect(keptFor(LEADS)).toStrictEqual(["Launch moved to Friday."]);
    expect(keptFor(FINANCE, PAIR)).toStrictEqual([]);
  });
});
