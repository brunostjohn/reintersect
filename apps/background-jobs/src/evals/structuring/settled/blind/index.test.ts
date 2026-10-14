import type { BlindCase } from "#evals/structuring/settled/blind/types";
import { ChatMessageSchema } from "@reintersect/chat-structuring/contract";
import { CORPUS } from "@reintersect/chat-structuring/corpus";
import { chatMessagesAt } from "@reintersect/chat-structuring/script";
import { Array, Option, Record, Schema } from "effect";
import { describe, expect, it } from "vitest";
import { BLIND_CASES, blindSettledExamples } from "#evals/structuring/settled/blind/index";
import { BLIND_POSITIVE_KINDS } from "#evals/structuring/settled/blind/types";

const BLIND_KIND_COUNTS = {
  weakAgreement: 8,
  strongAgreement: 6,
  buriedAgreement: 4,
  counterAgreed: 4,
  statusFact: 4,
  finishedWork: 4,
  opinion: 4,
  answeredQuestion: 3,
  beforeBacking: 3,
  agreedThenPushback: 3,
  partialOpenQuestion: 3,
  sarcasm: 2,
  earlierProposal: 2,
};

const MIN_TOPIC_WORDS = 4;

const backedByOthers = ({ evidence, lines }: BlindCase) => {
  const backing = Array.filterMap(evidence, (index) => Array.get(lines, index));

  return Option.exists(Array.head(backing), (proposal) =>
    Array.some(
      backing,
      ({ by, reactions = [] }) =>
        by !== proposal.by ||
        Array.some(reactions, ({ by: actors }) =>
          Array.some(actors, (actor) => actor !== proposal.by),
        ),
    ),
  );
};

describe("blind settled examples", () => {
  const examples = blindSettledExamples();

  it("decodes every case into valid chat messages", () => {
    const messages = Array.flatMap(examples, ({ messages: caseMessages }) => caseMessages);

    expect(examples).toHaveLength(BLIND_CASES.length);
    expect(Schema.decodeUnknownSync(Schema.Array(ChatMessageSchema))(messages)).toEqual(messages);
  });

  it("has the 50 uniquely named cases it was written with, 22 of them Agreed", () => {
    const ids = Array.map(examples, ({ id }) => id);

    expect(examples).toHaveLength(50);
    expect(new Set(ids).size).toBe(ids.length);
    expect(Array.filter(examples, ({ expected }) => expected)).toHaveLength(22);
    expect(
      Record.map(
        Array.groupBy(examples, ({ kind }) => kind),
        (group) => group.length,
      ),
    ).toEqual(BLIND_KIND_COUNTS);
    expect(Array.filter(BLIND_CASES, ({ hard }) => hard === true)).toHaveLength(11);
    expect(Array.every(examples, ({ source }) => source === "blind")).toBe(true);
  });

  it("points evidence at real lines and replies at earlier ones", () => {
    expect(
      Array.filter(
        BLIND_CASES,
        ({ evidence, lines }) =>
          !(
            Array.every(evidence, (index) => index >= 0 && index < lines.length) &&
            Array.every(lines, ({ replyTo }, index) => replyTo === undefined || replyTo < index)
          ),
      ),
    ).toEqual([]);
  });

  it("backs every Agreed case by someone other than the proposer and gives the rest no evidence", () => {
    expect(
      Array.map(
        Array.filter(BLIND_CASES, (testCase) =>
          Array.contains(BLIND_POSITIVE_KINDS, testCase.kind)
            ? !backedByOthers(testCase)
            : testCase.evidence.length > 0,
        ),
        ({ id }) => id,
      ),
    ).toEqual([]);
  });

  it("shares no person or topic line with the fixture scripts", () => {
    const corpusNames = new Set(
      Array.flatMap(CORPUS, ({ people }) => Array.map(people, ({ name }) => name.toLowerCase())),
    );
    const corpusLines = new Set(
      Array.flatMap(CORPUS, (script) =>
        Array.map(chatMessagesAt(script, Number.POSITIVE_INFINITY), ({ text }) =>
          text.toLowerCase(),
        ),
      ),
    );

    expect(
      Array.filter(
        Array.flatMap(examples, ({ people }) => Record.values(people)),
        (name) => corpusNames.has(name.toLowerCase()),
      ),
    ).toEqual([]);
    expect(
      Array.filter(
        Array.flatMap(examples, ({ messages }) => messages),
        ({ text }) =>
          text.split(" ").length >= MIN_TOPIC_WORDS && corpusLines.has(text.toLowerCase()),
      ),
    ).toEqual([]);
  });
});
