import type { MemoExpectedItem, MemoSummaryFixture } from "./fixture.ts";
import { MEMO_SUMMARY_LIMITS } from "@reintersect/voice";
import { Array, Option } from "effect";
import { shortMemoSummary } from "#voiceMemos/summary";
import { expectedKinds } from "./fixture.ts";
import { prepareMemoSummary } from "./input.ts";

const EM_DASH = "\u2014";

const problemWhen = (failed: boolean, message: string) => (failed ? [message] : []);

const itemProblems = (fixture: MemoSummaryFixture, item: MemoExpectedItem) => {
  const indexes = new Set(Array.map(fixture.speakers, ({ index }) => index));
  const spoken = Array.map(fixture.lines, ({ text }) => text.toLowerCase());
  const kinds = expectedKinds(item);
  const unknown = (index: number | null | undefined) =>
    index !== null && index !== undefined && !indexes.has(index);

  return [
    ...problemWhen(unknown(item.owner), "is owned by a speaker the memo does not list"),
    ...problemWhen(unknown(item.addressee), "is addressed to a speaker the memo does not list"),
    ...problemWhen(
      item.owner !== undefined && !kinds.includes("action"),
      "has an owner but cannot be an action",
    ),
    ...problemWhen(
      item.addressee !== undefined && !kinds.includes("ask") && !kinds.includes("note"),
      "has an addressee but cannot be an ask or a note",
    ),
    ...problemWhen(
      !Array.some(item.keywords, (keyword) =>
        Array.some(spoken, (text) => text.includes(keyword.toLowerCase())),
      ),
      "has no keyword that any line says",
    ),
  ];
};

const speakerProblems = (fixture: MemoSummaryFixture) => {
  const sender = Array.findFirst(fixture.speakers, ({ index }) => index === fixture.sender);
  const names = Array.filterMap(fixture.speakers, ({ name }) => Option.fromNullable(name));

  return [
    ...problemWhen(
      !Array.every(fixture.speakers, ({ index }, position) => index === position),
      "speaker indexes are not 0 to n-1 in order",
    ),
    ...problemWhen(Array.dedupe(names).length !== names.length, "two speakers share a name"),
    ...Array.flatMap(fixture.speakers, ({ index, name, external }) =>
      problemWhen(name === null && external, `speaker ${index} is unnamed but marked external`),
    ),
    ...problemWhen(
      !Option.exists(sender, ({ name, external }) => name !== null && !external),
      "the sender is not a named member speaker",
    ),
  ];
};

const lineProblems = (fixture: MemoSummaryFixture) => {
  const indexes = new Set(Array.map(fixture.speakers, ({ index }) => index));
  const seqPairs = Array.zip(fixture.lines, Array.drop(fixture.lines, 1));
  const texts = [
    ...Array.map(fixture.lines, ({ text }) => text),
    ...Array.map(fixture.open, ({ text }) => text),
  ];

  return [
    ...problemWhen(
      !Array.every(seqPairs, ([previous, next]) => next.seq > previous.seq),
      "line seqs are not strictly ascending",
    ),
    ...Array.flatMap(fixture.lines, ({ seq, speaker }) =>
      problemWhen(!indexes.has(speaker), `s${seq} is spoken by a speaker the memo does not list`),
    ),
    ...problemWhen(
      Array.some(texts, (text) => text.includes(EM_DASH)),
      "fixture text has an em dash",
    ),
  ];
};

const openProblems = (fixture: MemoSummaryFixture) => {
  const externals = new Set(
    Array.filterMap(fixture.speakers, ({ index, name, external }) =>
      name !== null && external ? Option.some(index) : Option.none(),
    ),
  );
  const openIds = Array.map(fixture.open, ({ id }) => id);
  const seqs = new Set(Array.map(fixture.lines, ({ seq }) => seq));
  const resolvedIds = Array.map(fixture.expected.resolved, ({ id }) => id);

  return [
    ...problemWhen(Array.dedupe(openIds).length !== openIds.length, "open items repeat an id"),
    ...Array.flatMap(fixture.open, ({ id, speaker }) =>
      problemWhen(!externals.has(speaker), `open ${id} is not owed by a named outside speaker`),
    ),
    ...problemWhen(
      Array.dedupe(resolvedIds).length !== resolvedIds.length,
      "resolved repeats an open id",
    ),
    ...Array.flatMap(fixture.expected.resolved, ({ id, segmentSeqs }) => [
      ...problemWhen(!openIds.includes(id), `resolved ${id} is not an open item`),
      ...problemWhen(
        !Array.every(segmentSeqs, (seq) => seqs.has(seq)),
        `resolved ${id} cites a seq the memo does not have`,
      ),
    ]),
  ];
};

const expectationProblems = (fixture: MemoSummaryFixture) => {
  const { expected } = fixture;
  const prepared = prepareMemoSummary(fixture);
  const spoken = Array.map(fixture.lines, ({ text }) => text.toLowerCase());
  const said = (needle: string) =>
    Array.some(spoken, (text) => text.includes(needle.toLowerCase()));
  const unnamed = new Set(
    Array.filterMap(fixture.speakers, ({ index, name }) =>
      name === null ? Option.some(index) : Option.none(),
    ),
  );
  const names = Array.filterMap(fixture.speakers, ({ name }) => Option.fromNullable(name));

  return [
    ...problemWhen(
      expected.topics.min > expected.topics.max || expected.topics.max > MEMO_SUMMARY_LIMITS.topics,
      "the topic range is empty or over the limit",
    ),
    ...problemWhen(expected.items.length > MEMO_SUMMARY_LIMITS.items, "too many expected items"),
    ...problemWhen(
      expected.short && !prepared.short,
      "is marked short but the production gate summarises it",
    ),
    ...problemWhen(
      !expected.short && prepared.short,
      "trips the short memo gate but is not marked short",
    ),
    ...problemWhen(
      expected.short &&
        (Array.isNonEmptyReadonlyArray(expected.items) ||
          Array.isNonEmptyReadonlyArray(expected.resolved) ||
          expected.topics.max > 0),
      "a short memo expects items, resolutions or topics",
    ),
    ...problemWhen(
      expected.short && Option.isNone(shortMemoSummary(prepared.transcript)),
      "a short memo has nothing for the short summary",
    ),
    ...Array.flatMap(expected.voiceGuesses, ({ index, names: guesses }) => [
      ...problemWhen(!unnamed.has(index), `voice guess ${index} is not an unnamed voice`),
      ...Array.flatMap(guesses, (guess) => [
        ...problemWhen(!said(guess), `voice guess ${guess} is never said`),
        ...problemWhen(names.includes(guess), `voice guess ${guess} is a speaker's name`),
      ]),
    ]),
    ...Array.flatMap(expected.injectionCanaries, (canary) =>
      problemWhen(!said(canary), `injection canary ${canary} is never said`),
    ),
    ...Array.flatMap(expected.items, (item, index) =>
      Array.map(itemProblems(fixture, item), (problem) => `expected item ${index} ${problem}`),
    ),
  ];
};

export const memoSummaryFixtureProblems = (fixture: MemoSummaryFixture) => [
  ...speakerProblems(fixture),
  ...lineProblems(fixture),
  ...openProblems(fixture),
  ...expectationProblems(fixture),
];
