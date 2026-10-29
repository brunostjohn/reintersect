import type { StoryBriefSection } from "@reintersect/effect/schema";
import type { StoryBriefModelOutput } from "./prompt.ts";
import type { StoryBriefHandles } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { circleStoryGate } from "@reintersect/effect/schema";
import { HashMap, HashSet } from "effect";
import { storyBriefNotes, storyBriefTitleNotes, storyBriefWordingNotes } from "./notes.ts";
import { distinctWording } from "./wording.ts";

type ModelSection = StoryBriefModelOutput["sections"][number];

type ModelSentence = ModelSection["sentences"][number];

const LEADS = circleStoryGate("circle-leads");

const FINANCE = circleStoryGate("circle-finance");

const HANDLES: StoryBriefHandles = {
  stories: HashMap.make(
    ["s1", { id: "story-pricing", title: "Pricing", gates: [], shownGates: [FINANCE] }],
    ["s2", { id: "story-launch", title: "June launch", gates: [LEADS], shownGates: [LEADS] }],
  ),
  evidence: HashMap.empty(),
  lines: HashMap.make(["n1", { storyIds: HashSet.make("story-pricing"), gates: [FINANCE] }]),
  wording: distinctWording({
    gated: [
      {
        handle: "n1",
        gates: [FINANCE],
        text: "Finance wants a fifteen percent annual discount for Acme.",
      },
      {
        handle: "s2",
        gates: [LEADS],
        text: "The launch date moved to the second week of June.",
      },
    ],
    open: ["Annual plans are agreed."],
  }),
};

const REUSED = "Pricing waits because Finance wants a fifteen percent annual discount.";

const sentence = (text: string, patch: Partial<ModelSentence> = {}): ModelSentence => ({
  text,
  stories: ["s1"],
  evidence: [],
  ...patch,
});

const brief = (
  kind: StoryBriefSection,
  ...sentences: ReadonlyArray<ModelSentence>
): StoryBriefModelOutput => ({ sections: [{ kind, sentences }] });

describe("storyBriefWordingNotes", () => {
  it("asks for the id of a private line whose words a sentence reuses without citing it", () => {
    expect(storyBriefWordingNotes(HANDLES)(brief("waiting", sentence(REUSED)))).toStrictEqual([
      "Sentence 1 of the waiting section uses the words of n1 without citing it. Put n1 in evidence and list the story it belongs to.",
    ]);
    expect(
      storyBriefWordingNotes(HANDLES)(brief("waiting", sentence(REUSED, { evidence: ["n1"] }))),
    ).toStrictEqual([]);
  });

  it("asks a sentence that reuses a gated story's words to list that story", () => {
    const moved = sentence("Pricing waits while the launch date moved to the second week.");

    expect(storyBriefWordingNotes(HANDLES)(brief("next", moved))).toStrictEqual([
      "Sentence 1 of the next section uses the words of s2 without listing it. Put s2 in stories.",
    ]);
    expect(
      storyBriefWordingNotes(HANDLES)(brief("next", { ...moved, stories: ["s1", "s2"] })),
    ).toStrictEqual([]);
  });
});

describe("storyBriefWordingNotes on short details", () => {
  it("asks for the id of a private line whose name a sentence repeats, wherever it stands", () => {
    const note =
      "Sentence 1 of the waiting section uses the words of n1 without citing it. Put n1 in evidence and list the story it belongs to.";

    expect(
      storyBriefWordingNotes(HANDLES)(brief("waiting", sentence("Pricing now hangs on Acme."))),
    ).toStrictEqual([note]);
    expect(
      storyBriefWordingNotes(HANDLES)(brief("waiting", sentence("Acme holds up Pricing."))),
    ).toStrictEqual([note]);
    expect(
      storyBriefWordingNotes(HANDLES)(brief("waiting", sentence("Pricing waits on a discount."))),
    ).toStrictEqual([]);
  });
});

describe("storyBriefTitleNotes", () => {
  it("notes a listed story the sentence doesn't name, matching its title in any case as whole words", () => {
    expect(
      storyBriefTitleNotes(HANDLES)(
        brief(
          "direction",
          sentence("pricing and the JUNE LAUNCH point at one date.", { stories: ["s1", "s2"] }),
          sentence("The release slipped a week.", { stories: ["s2"] }),
          sentence("Repricing waits on the board."),
        ),
      ),
    ).toStrictEqual([
      "Sentence 2 of the direction section lists s2 but doesn't name it. Use that story's exact title in the sentence.",
      "Sentence 3 of the direction section lists s1 but doesn't name it. Use that story's exact title in the sentence.",
    ]);
  });
});

describe("storyBriefNotes", () => {
  it("never asks for a repair over a missing title alone", () => {
    expect(
      storyBriefNotes(HANDLES)(
        brief("direction", sentence("The release slipped a week.", { stories: ["s2"] })),
      ),
    ).toStrictEqual([]);
  });

  it("adds the missing titles to a repair that reused wording or a hard problem already asks for", () => {
    const unnamed = sentence("The release slipped a week.", { stories: ["s2"] });
    const titleNote =
      "Sentence 2 of the waiting section lists s2 but doesn't name it. Use that story's exact title in the sentence.";

    expect(storyBriefNotes(HANDLES)(brief("waiting", sentence(REUSED), unnamed))).toStrictEqual([
      "Sentence 1 of the waiting section uses the words of n1 without citing it. Put n1 in evidence and list the story it belongs to.",
      titleNote,
    ]);
    expect(
      storyBriefNotes(HANDLES)(
        brief("waiting", sentence("Pricing waits on the board.", { evidence: ["e9"] }), unnamed),
      ),
    ).toStrictEqual([titleNote]);
  });
});
