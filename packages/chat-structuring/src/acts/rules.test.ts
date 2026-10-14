import type { ChatMessage } from "#contract/index";
import { Array, Option } from "effect";
import { describe, expect, it } from "vitest";
import { corpusById } from "#corpus/index";
import { chatMessagesAt } from "#script/index";
import { hasRoomCue, isGroupQuestion, tagActs } from "./rules.ts";
import { isReactionOnly } from "./text.ts";

const streamOf = (scriptId: string) =>
  chatMessagesAt(Option.getOrThrow(corpusById(scriptId)), Number.POSITIVE_INFINITY);

const LAUNCH = streamOf("launch-week-tangle");

const ACKS = streamOf("acks-and-turn-taking");

const tagIn = (stream: ReadonlyArray<ChatMessage>, id: string) => {
  const index = Array.findFirstIndex(stream, (candidate) => candidate.id === id).pipe(
    Option.getOrThrow,
  );

  return tagActs({ message: Array.unsafeGet(stream, index), context: Array.take(stream, index) });
};

const message = (overrides: Partial<ChatMessage>): ChatMessage => ({
  id: "x1",
  authorId: "kai",
  authorKind: "member",
  createdAt: "2026-10-05T09:00:00.000Z",
  text: "",
  mentions: [],
  references: [],
  attachments: [],
  reactions: [],
  source: "native",
  ...overrides,
});

describe("tagActs on corpus messages", () => {
  it.each([
    ["m03", ["question", "request"]],
    ["m21", ["question"]],
    ["m26", ["answer", "completion"]],
    ["m30", ["smalltalk"]],
    ["m38", ["commitment"]],
    ["m46", ["completion"]],
    ["m53", ["answer", "agreement"]],
    ["m69", ["smalltalk"]],
  ])("tags launch-week %s", (id, acts) => {
    expect(tagIn(LAUNCH, id).acts).toEqual(acts);
  });

  it.each([
    ["a12", ["proposal"]],
    ["a14", ["commitment"]],
    ["a15", ["agreement"]],
    ["a18", ["agreement"]],
    ["a41", ["completion"]],
    ["a51", ["status_update"]],
  ])("tags acks-and-turn-taking %s", (id, acts) => {
    expect(tagIn(ACKS, id).acts).toEqual(acts);
  });

  it("tags a lone emoji as an acknowledgement", () => {
    expect(tagIn(LAUNCH, "m36")).toMatchObject({ acts: ["acknowledgement"], confidence: 0.9 });
  });

  it("finds addressees from mentions and reply targets", () => {
    expect(tagIn(LAUNCH, "m21").addressedTo).toEqual(["theo"]);
    expect(tagIn(LAUNCH, "m23").addressedTo).toEqual(["kai"]);
    expect(tagIn(ACKS, "a01").addressedTo).toEqual(["kai"]);
  });
});

describe("tagActs on hand-written messages", () => {
  it("addresses a second-person question to the previous speaker", () => {
    const previous = message({ id: "p1", authorId: "ada", text: "deploy is stuck again" });
    const result = tagActs({
      message: message({ text: "did you restart the worker?" }),
      context: [previous],
    });

    expect(result.acts).toEqual(["question"]);
    expect(result.addressedTo).toEqual(["ada"]);
  });

  it("does not address a question without a second person", () => {
    const previous = message({ id: "p1", authorId: "ada", text: "deploy is stuck again" });

    expect(
      tagActs({ message: message({ text: "is the worker up?" }), context: [previous] }).addressedTo,
    ).toEqual([]);
  });

  it("leaves a question to the room unaddressed, though it says you", () => {
    const previous = message({ id: "p1", authorId: "ada", text: "deploy is stuck again" });
    const result = tagActs({
      message: message({ text: "does anyone know if you need a restart after the migration?" }),
      context: [previous],
    });

    expect(result.acts).toEqual(["question"]);
    expect(result.addressedTo).toEqual([]);
  });

  it("reads laughter and GIFs as small talk", () => {
    expect(tagActs({ message: message({ text: "😂" }), context: [] }).acts).toEqual(["smalltalk"]);
    expect(
      tagActs({
        message: message({ attachments: [{ kind: "gif", name: "party.gif" }] }),
        context: [],
      }).acts,
    ).toEqual(["smalltalk"]);
  });

  it("tags agreement emoji and disagreement", () => {
    expect(tagActs({ message: message({ text: "👍" }), context: [] }).acts).toEqual([
      "agreement",
      "acknowledgement",
    ]);
    expect(
      tagActs({ message: message({ text: "hmm, i don't think that works" }), context: [] }).acts,
    ).toEqual(["disagreement"]);
  });

  it("falls back to other with low confidence", () => {
    expect(tagActs({ message: message({ text: "the vendor portal" }), context: [] })).toMatchObject(
      { acts: ["other"], confidence: 0.3 },
    );
  });

  it("does not treat a bare question mark as a question", () => {
    for (const text of ["?", "lol?", "really?", "the 1:40 one?"]) {
      expect(tagActs({ message: message({ text }), context: [] }).acts).not.toContain("question");
    }
    expect(
      tagActs({ message: message({ text: "any update on the cut?" }), context: [] }).acts,
    ).toContain("question");
  });

  it("reads only the head of a long paste", () => {
    const paste = `${"stack frame at worker.ts:12\n".repeat(40)}what does this mean?`;

    expect(tagActs({ message: message({ text: paste }), context: [] }).acts).not.toContain(
      "question",
    );
  });

  it("does not read a commitment as a question", () => {
    expect(
      tagActs({ message: message({ text: "will do it after lunch" }), context: [] }).acts,
    ).toEqual(["commitment"]);
  });
});

describe("tagActs on agreement-seeking and agreeing phrases", () => {
  const actsOf = (text: string) => tagActs({ message: message({ text }), context: [] }).acts;

  it("treats a question that also agrees as asking for agreement", () => {
    expect(actsOf("ok i'm happy. ship it in 2.14?")).toContain("proposal");
    expect(actsOf("ok i'm happy. ship it in 2.14?")).not.toContain("agreement");
  });

  it.each(["ok, ship it?", "sounds good?", "everyone ok with friday? ship it then?"])(
    "reads %s as asking for agreement",
    (text) => {
      expect(actsOf(text)).toContain("proposal");
      expect(actsOf(text)).not.toContain("agreement");
    },
  );

  it.each([
    "Sounds good, who's writing the release notes?",
    "yes! when do we start?",
    "Makes sense, what's the deadline?",
    "Perfect, thanks. When is the review?",
    "@kai sounds good, when does the rollout start?",
  ])("keeps %s as an agreement followed by a question", (text) => {
    expect(actsOf(text)).toEqual(expect.arrayContaining(["question", "agreement"]));
    expect(actsOf(text)).not.toContain("proposal");
  });

  it("keeps an agreement that is followed by a question that proposes something", () => {
    expect(actsOf("Agreed. Should we tell the client?")).toEqual(
      expect.arrayContaining(["question", "proposal", "agreement"]),
    );
  });

  it("keeps an agreement that comes with a request as an agreement", () => {
    expect(actsOf("sounds good, can you send the link?")).toContain("agreement");
    expect(actsOf("sounds good, can you send the link?")).not.toContain("proposal");
  });

  it.each(["I like that", "19 is fine. sign it", "sounds fine to me"])(
    "tags %s as an agreement",
    (text) => {
      expect(actsOf(text)).toContain("agreement");
    },
  );
});

describe("an answer that asks something back", () => {
  const asked = message({
    id: "p1",
    authorId: "kai",
    text: "@Theo did you change the sender name in Loops last week?",
    mentions: ["theo"],
  });

  it("is an answer, not a new question", () => {
    const result = tagActs({
      message: message({
        id: "p2",
        authorId: "theo",
        text: 'yes, to "Reintersect team". was that bad?',
        replyToId: "p1",
      }),
      context: [asked],
    });

    expect(result.acts).toContain("answer");
    expect(result.acts).not.toContain("question");
  });

  it("keeps a clarifying question that doesn't answer first", () => {
    const result = tagActs({
      message: message({ id: "p2", authorId: "theo", text: "which sender name?", replyToId: "p1" }),
      context: [asked],
    });

    expect(result.acts).toEqual(["question"]);
    expect(result.addressedTo).toEqual(["kai"]);
  });
});

describe("isGroupQuestion", () => {
  it.each([
    "do we move jobs off bullmq or not?",
    "ok the pg-boss question. do we move jobs off bullmq or not?",
    "one more: can we show a banner while a reindex runs?",
    "should we ship it on friday?",
  ])("hears a choice put to the group in %s", (text) => {
    expect(isGroupQuestion(text)).toBe(true);
  });

  it.each([
    "anyone know why do we get this error?",
    "does anyone know if we can use pgbouncer?",
    "can someone check the deploy?",
  ])("hears no group choice in %s", (text) => {
    expect(isGroupQuestion(text)).toBe(false);
  });
});

describe("hasRoomCue", () => {
  it.each([
    "anyone know how to fix this?",
    "does anyone know if railway postgres has pgbouncer built in?",
    "can someone take a look at the deploy",
    "anybody seen this error before?",
    "someone please review the migration",
    "who knows how the webhook secret rotates?",
    "any ideas why the settings page renders twice?",
    "everyone ok with shipping friday?",
    "hey, has anybody tried the new SDK yet?",
  ])("hears the room in %s", (text) => {
    expect(hasRoomCue(text)).toBe(true);
  });

  it.each([
    "anyone can join the settings review at 4, it's in the big room",
    "someone left the staging flag on again",
    "I asked someone at Railway about it",
    "everyone got an email with their secret santa",
    "they invited everyone, 58 accepted already",
    "@Kai can you check the logs?",
    "what are the per-key limits?",
  ])("hears no room in %s", (text) => {
    expect(hasRoomCue(text)).toBe(false);
  });
});

describe("isReactionOnly", () => {
  it.each([
    ["👍", true],
    ["🙌🙌", true],
    [":tada:", true],
    ["+1", false],
    ["inbox ✅", false],
  ])("%s → %s", (text, expected) => {
    expect(isReactionOnly(message({ text }))).toBe(expected);
  });
});
