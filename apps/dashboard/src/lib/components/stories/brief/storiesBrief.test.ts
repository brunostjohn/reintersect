import type { StoryBriefSection, StoryBriefSentence, StoryGate } from "@reintersect/effect/schema";
import { circleStoryGate, pairStoryGate } from "@reintersect/effect/schema";
import { describe, expect, it } from "vitest";
import {
  briefSectionsOf,
  briefSentenceSources,
  briefSentencesOf,
  briefSourceKey,
  briefStoryIds,
  readableSentences,
  STORIES_BRIEF_MENTION_SLOTS,
  sentenceMentions,
  storyMentionOf,
} from "./storiesBrief";

const LEADS = circleStoryGate("circle_leads");

const FINANCE = circleStoryGate("circle_finance");

const PAIR = pairStoryGate("member_a", "member_b");

interface SentenceOptions {
  readonly storyIds?: ReadonlyArray<string>;
  readonly section?: StoryBriefSection;
  readonly gates?: ReadonlyArray<StoryGate>;
  readonly sources?: StoryBriefSentence["sources"];
}

const sentence = (
  text: string,
  { storyIds = [], section = "direction", gates = [], sources }: SentenceOptions = {},
) => ({
  section,
  text,
  storyIds,
  sources: sources ?? [{ kind: "story" as const, id: storyIds[0] ?? "story_a" }],
  gates,
  accessGates: gates,
});

describe("briefSentencesOf", () => {
  it("reads the sentences of a ready brief", () => {
    const sentences = [sentence("The mobile app waits on Grace.", { storyIds: ["story_app"] })];

    expect(briefSentencesOf({ status: "ready", sentences })).toEqual(sentences);
  });

  it("shows nothing for a missing, pending or failed brief", () => {
    const sentences = [sentence("Pricing is settling on annual plans.")];

    expect(briefSentencesOf(undefined)).toEqual([]);
    expect(briefSentencesOf(null)).toEqual([]);
    expect(briefSentencesOf({ status: "pending", sentences })).toEqual([]);
    expect(briefSentencesOf({ status: "failed", sentences })).toEqual([]);
  });

  it("drops a brief whose stored sentences don't match the schema", () => {
    expect(briefSentencesOf({ status: "ready", sentences: [{ text: 4 }] })).toEqual([]);
    expect(briefSentencesOf({ status: "ready", sentences: "nope" })).toEqual([]);
    expect(
      briefSentencesOf({
        status: "ready",
        sentences: [{ ...sentence("No section."), section: "summary" }],
      }),
    ).toEqual([]);
  });

  it("skips sentences with nothing to read", () => {
    const kept = sentence("Onboarding is lining up behind the launch.");

    expect(briefSentencesOf({ status: "ready", sentences: [sentence("   "), kept] })).toEqual([
      kept,
    ]);
  });
});

describe("briefStoryIds", () => {
  it("lists each mentioned story once, in reading order", () => {
    expect(
      briefStoryIds([
        sentence("One.", { storyIds: ["story_b", "story_a"] }),
        sentence("Two.", { storyIds: ["story_a", "story_c"] }),
      ]),
    ).toEqual(["story_b", "story_a", "story_c"]);
  });

  it("never asks for more stories than a reader's brief can draw on", () => {
    const sentences = Array.from({ length: 10 }, (_, index) =>
      sentence(`Line ${index}.`, { storyIds: [`story_${index}_a`, `story_${index}_b`] }),
    );

    expect(STORIES_BRIEF_MENTION_SLOTS).toBe(12);
    expect(briefStoryIds(sentences)).toHaveLength(STORIES_BRIEF_MENTION_SLOTS);
  });
});

describe("briefSectionsOf", () => {
  it("groups sentences into sections in reading order and leaves empty sections out", () => {
    const sections = briefSectionsOf([
      sentence("Next, the launch.", { section: "next" }),
      sentence("Everything points at the launch.", { section: "direction" }),
      sentence("Grace holds the review.", { section: "waiting" }),
      sentence("Legal holds the contract.", { section: "waiting" }),
    ]);

    expect(sections.map(({ kind }) => kind)).toEqual(["direction", "waiting", "next"]);
    expect(sections[1]?.sentences.map(({ text }) => text)).toEqual([
      "Grace holds the review.",
      "Legal holds the contract.",
    ]);
    expect(briefSectionsOf([])).toEqual([]);
  });

  it("leaves every gate on its own sentence and none on the heading", () => {
    const partners = sentence("Five partners owe calls.", { section: "waiting", gates: [LEADS] });
    const auditor = sentence("Grace chases the auditor.", {
      section: "waiting",
      gates: [PAIR, LEADS],
    });
    const finance = sentence("Finance moved.", { section: "waiting", gates: [FINANCE] });

    expect(briefSectionsOf([partners, auditor, finance])).toEqual([
      { kind: "waiting", sentences: [partners, auditor, finance] },
    ]);
  });
});

describe("storyMentionOf", () => {
  it("keeps what a mention shows and marks machine titles", () => {
    expect(
      storyMentionOf({ id: "story_a", emoji: "📱", title: " Mobile app ", titleSource: "machine" }),
    ).toEqual({ id: "story_a", emoji: "📱", title: "Mobile app", machine: true });
    expect(
      storyMentionOf({ id: "story_b", emoji: null, title: "Pricing", titleSource: "person" }),
    ).toEqual({ id: "story_b", emoji: null, title: "Pricing", machine: false });
  });
});

describe("sentenceMentions", () => {
  it("returns the known stories of a sentence once each, skipping unknown ones", () => {
    const app = { id: "story_app", emoji: "📱", title: "Mobile app", machine: false };
    const mentions = new Map([[app.id, app]]);

    expect(
      sentenceMentions(
        sentence("Text.", { storyIds: ["story_app", "story_gone", "story_app"] }),
        mentions,
      ),
    ).toEqual([app]);
  });
});

describe("readableSentences", () => {
  const app = { id: "story_app", emoji: "📱", title: "Mobile app", machine: false };

  it("drops a sentence when any story it cites didn't resolve for this reader", () => {
    const shown = sentence("The mobile app waits on Grace.", { storyIds: ["story_app"] });
    const hidden = sentence("Pricing and the app point at one launch.", {
      storyIds: ["story_app", "story_private"],
    });

    expect(readableSentences([shown, hidden], new Map([[app.id, app]]))).toEqual([shown]);
  });

  it("keeps sentences that cite no story", () => {
    const plain = sentence("Two stories went quiet this week.");

    expect(readableSentences([plain], new Map())).toEqual([plain]);
  });
});

describe("briefSourceKey", () => {
  it("keys a source by kind and id", () => {
    expect(briefSourceKey({ kind: "decision", id: "decision_a" })).toBe("decision:decision_a");
  });
});

describe("briefSentenceSources", () => {
  it("adds the stories a sentence cites after the sources it already lists", () => {
    const decision = { kind: "decision" as const, id: "decision_annual" };
    const call = { kind: "call" as const, id: "call_pricing" };

    expect(
      briefSentenceSources(
        sentence("Annual plans are settling.", {
          storyIds: ["story_pricing"],
          sources: [decision, call],
        }),
      ),
    ).toEqual([decision, call, { kind: "story", id: "story_pricing" }]);
  });

  it("lists a story once when it's both a source and a cited story", () => {
    const app = { kind: "story" as const, id: "story_app" };
    const review = { kind: "conversation" as const, id: "post_review" };

    expect(
      briefSentenceSources(
        sentence("The mobile app waits on onboarding.", {
          storyIds: ["story_app", "story_onboarding", "story_app"],
          sources: [app, review],
        }),
      ),
    ).toEqual([app, review, { kind: "story", id: "story_onboarding" }]);
  });
});
