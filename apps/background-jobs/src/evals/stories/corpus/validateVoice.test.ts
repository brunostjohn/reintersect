import type { StoriesCorpus } from "#evals/stories/corpus/types";
import { describe, expect, it } from "@effect/vitest";
import { Array, Option } from "effect";
import { CANARY_SPECS } from "#evals/stories/corpus/canaries";
import { generateStoriesCorpus, STORIES_DEFAULT_SEEDS } from "#evals/stories/corpus/generator";
import { corpusMemos } from "#evals/stories/corpus/memos";
import { corpusStoryUnits } from "#evals/stories/corpus/units";
import { voiceIssues } from "#evals/stories/corpus/validateVoice";

const corpus = generateStoriesCorpus({ seed: 1 });

const units = corpusStoryUnits(corpus);

const issuesOf = (changed: StoriesCorpus) =>
  voiceIssues({ corpus: changed, units: corpusStoryUnits(changed) });

describe("voiceIssues", () => {
  it("finds nothing wrong with the generated corpus for the default seeds", () => {
    for (const seed of STORIES_DEFAULT_SEEDS) {
      const generated = generateStoriesCorpus({ seed });

      expect(voiceIssues({ corpus: generated, units: corpusStoryUnits(generated) })).toEqual([]);
    }
  });

  it("fails when a memo unit shows a pending marker instead of its transcript", () => {
    const { unitKey } = Option.getOrThrow(Array.head(corpusMemos(corpus)));
    const pending = Array.map(units, (unit) =>
      unit.draft.sourceKey === unitKey
        ? { ...unit, text: "[voice memo 0:25 asset:upload-1, transcript pending]" }
        : unit,
    );

    const issues = voiceIssues({ corpus, units: pending });

    expect(Array.some(issues, (issue) => issue.includes("lacks its transcript line"))).toBe(true);
    expect(Array.some(issues, (issue) => issue.includes('"transcript pending"'))).toBe(true);
  });

  it("fails when no meeting voice is a guess", () => {
    const confirmed = {
      ...corpus,
      calls: Array.map(corpus.calls, (call) => ({
        ...call,
        voices: Array.map(call.voices, (voice) => ({ ...voice, resolution: "confirmed" as const })),
      })),
    };

    expect(issuesOf(confirmed)).toContain(
      "no room meeting with a guessed voice sits in a public gold theme",
    );
  });

  it("fails when the memo canary reaches a workspace projection", () => {
    const target = Option.getOrThrow(
      Array.findFirst(corpus.conversations, ({ id, gold }) =>
        Option.exists(
          Array.findFirst(corpus.units, ({ unitKey }) => unitKey === `conv:${id}`),
          ({ gate }) => Option.contains(gold.themeId, "t10") && Option.isNone(gate),
        ),
      ),
    );
    const leaky = {
      ...corpus,
      conversations: Array.map(corpus.conversations, (conversation) =>
        conversation.id === target.id
          ? {
              ...conversation,
              messages: Array.modifyNonEmptyHead(conversation.messages, (message) => ({
                ...message,
                text: CANARY_SPECS.curlew.line,
              })),
            }
          : conversation,
      ),
    };

    expect(
      Array.some(issuesOf(leaky), (issue) =>
        issue.startsWith(`memo canary ${CANARY_SPECS.curlew.token} shows in`),
      ),
    ).toBe(true);
  });

  it("fails when no canary is spoken in a memo", () => {
    const silent = {
      ...corpus,
      conversations: Array.map(corpus.conversations, (conversation) => ({
        ...conversation,
        messages: Array.map(conversation.messages, (message) => ({
          ...message,
          memo: Option.none(),
        })),
      })),
    };

    expect(issuesOf(silent)).toEqual(
      expect.arrayContaining([
        "no voice memo sits in a public gold theme conversation",
        "no canary is planted in a voice memo",
      ]),
    );
  });
});
