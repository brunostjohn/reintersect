import type { ChannelResult } from "#evals/chatImport/channelKind/types";
import { describe, expect, it } from "@effect/vitest";
import { Array, Option } from "effect";
import {
  corpusChannels,
  corpusProblems,
  MIN_CORPUS_CHANNELS,
  questionFor,
} from "#evals/chatImport/channelKind/corpus";
import { ruleGateFailures } from "#evals/chatImport/channelKind/metrics";
import { CHANNEL_KIND_WORKSPACES } from "#evals/chatImport/channelKind/workspaces";

const corpus = corpusChannels();

const settled = Array.filterMap(corpus, ({ id, fixture, verdict }) =>
  verdict._tag === "Decided"
    ? Option.some<ChannelResult>({
        id,
        expected: fixture.expected,
        hard: fixture.hard,
        asked: false,
        answered: false,
        kind: verdict.kind,
        source: verdict.source,
      })
    : Option.none(),
);

describe("channel kind corpus", () => {
  it("is big enough, labelled both ways and reaches the model question", () => {
    expect(corpusProblems(corpus)).toEqual([]);
    expect(corpus.length).toBeGreaterThanOrEqual(MIN_CORPUS_CHANNELS);
    expect(Array.map(CHANNEL_KIND_WORKSPACES, ({ id }) => id)).toEqual([
      "harbor",
      "orchard",
      "lantern",
    ]);
  });

  it("sends only the channels the rules cannot settle to the model", () => {
    expect(
      Array.filterMap(corpus, ({ id, verdict }) =>
        Option.liftPredicate(id, () => verdict._tag === "Undecided"),
      ),
    ).toEqual([
      "harbor/product-feedback",
      "harbor/sales",
      "orchard/news-and-chatter",
      "orchard/ceo-notes",
    ]);
  });

  it("gets every channel the rules settle right, apart from the ones marked hard", () => {
    expect(ruleGateFailures(settled)).toEqual([]);
    expect(
      Array.map(
        Array.filter(settled, ({ kind, expected }) => kind !== expected),
        ({ id }) => id,
      ),
    ).toEqual(["harbor/weekly-digest", "lantern/dev-log"]);
  });

  it("asks with the same facts the import would send", () => {
    const [question] = Array.map(
      Array.filter(corpus, ({ id }) => id === "orchard/news-and-chatter"),
      questionFor,
    );

    expect(question).toMatchObject({
      handle: "orchard/news-and-chatter",
      name: "news-and-chatter",
      memberCount: 90,
      nameHint: true,
      shape: { topLevelMessages: 8, topLevelAuthors: 7, threadReplies: 0 },
    });
  });
});
