import type { ChatMessage, ConversationCard } from "@reintersect/chat-structuring/contract";
import { describe, expect, it } from "@effect/vitest";
import { SETTLED_PROPOSAL_KINDS } from "@reintersect/chat-structuring/contract";
import { DEFAULT_STATUS_SET } from "@reintersect/chat-structuring/status";
import { JSONSchema } from "effect";
import { joinPromptParts } from "#circleChat/prompts/cache";
import {
  requestClosePromptParts,
  SettledAnswerSchema,
  STRUCTURING_REQUEST_CLOSE_PROMPT_VERSION,
  STRUCTURING_STATUS_PROMPT_VERSION,
  settledPrompt,
  statusPrompt,
} from "#circleChat/prompts/cards";

const AT = "2026-10-05T10:00:00.000Z";

const CARD: ConversationCard = {
  id: "post-1",
  title: "Weekly sync",
  line: "",
  status: "discussing",
  explicit: false,
  participants: [],
  openQuestions: [],
  waitingOn: [],
  references: [],
  lastMessages: [],
  messageCount: 2,
  lastActivityAt: AT,
};

const say = (id: string, authorId: string, text: string, extra: Partial<ChatMessage> = {}) =>
  ({
    id,
    authorId,
    authorKind: "member",
    createdAt: AT,
    text,
    mentions: [],
    references: [],
    attachments: [],
    reactions: [],
    source: "native",
    ...extra,
  }) satisfies ChatMessage;

const prompt = settledPrompt({
  card: CARD,
  messages: [
    say("m1", "kai", "let's move the weekly sync to thursdays", {
      reactions: [{ emoji: "\u{1F44D}", actorIds: ["ada"] }],
    }),
    say("m2", "theo", "works for me"),
  ],
  people: { kai: "Kai", ada: "Ada", theo: "Theo" },
  at: AT,
});

describe("the settled prompt", () => {
  it("keeps the example phrases the owner asked to keep", () => {
    for (const phrase of [
      "(can you look at this, on it, I'll add it to the list)",
      "(nice, sounds great, ok fantastic)",
      "followed by thanks or ok",
      "agreeing with an opinion or observation that commits nobody to anything",
      "calls, times, pings, where someone is, getting together",
      "jokes and banter",
      "When the only acceptance is a short ok or a reaction",
      "The proposer agreeing with themselves never counts.",
    ]) {
      expect(prompt).toContain(phrase);
    }
  });

  it("names every kind the answer can report", () => {
    for (const kind of SETTLED_PROPOSAL_KINDS) {
      expect(prompt).toContain(`- ${kind}:`);
    }
  });

  it("shows reactions on the messages, like the status prompt", () => {
    expect(prompt).toContain("(reactions: \u{1F44D} from Ada)");
  });

  it("never uses an em dash", () => {
    expect(prompt).not.toContain(String.fromCodePoint(0x20_14));
  });

  it("asks for a list of proposals with the fields code decides on", () => {
    const schema = JSON.stringify(JSONSchema.make(SettledAnswerSchema));

    for (const field of [
      "proposals",
      "proposalId",
      "kind",
      "commits",
      "acceptanceIds",
      "objectionIds",
      "statement",
    ]) {
      expect(schema).toContain(`"${field}"`);
    }
    expect(schema).not.toContain('"confidence"');
  });
});

const STATUS_INPUT = {
  card: CARD,
  messages: [
    say("m1", "kai", "@Ada can you send the deck?", {
      mentions: ["ada"],
      reactions: [{ emoji: "\u{1F44D}", actorIds: ["theo"] }],
    }),
    say("m2", "ada", "sent it"),
  ],
  people: { kai: "Kai", ada: "Ada", theo: "Theo" },
  at: AT,
};

const STATUS_PROMPT_2026_10_24_2 = [
  "You read one conversation from a team chat and say where it stands.",
  "statusId is one of these ids: discussing (discussing), waiting (waiting), agreed (agreed), decided (decided), doing (doing), done (done), quiet (quiet). Never choose a decided or quiet status: a Decision sets decided and time sets quiet. Runs, pull requests and Linear issues also set doing and done.",
  "Choose waiting when a question or request is addressed to a person who has not answered, reacted or handed it on yet. List those people's ids in waitingOn; otherwise waitingOn is empty.",
  "A message that only mentions people, sent by the asker within two minutes of their own question, addresses that question to the people it mentions.",
  "Choose waiting with an empty waitingOn and waitingOnRoom true when someone asks the whole room (anyone, someone, does anyone know, any ideas) and nobody else has replied to it, answered it or reacted to it yet. A person who is named or pinged comes first: list them in waitingOn and leave waitingOnRoom false. Otherwise waitingOnRoom is false.",
  "A question that puts a choice to the group (do we, can we, should we) is discussing, not a question to the room. A reply that answers someone, even with a question back to them, doesn't make the conversation wait on them.",
  "Choose agreed when a proposal has a clear yes from someone other than the person who proposed it and nothing since reopens it.",
  "Choose done only when the chat shows the conversation's work is finished in one of two ways:",
  "- the person who did the work says it's finished (fixed, shipped, merged, deployed, live, sorted), or Reintersect gave its own answer or run summary, and then someone else acknowledges that message (thanks, nice, got it, an emoji like 🙌) by replying to it, writing right after it or reacting to it;",
  "- someone asked the conversation's open question, someone else answered it, and then the person who asked closed it (thanks, got it, cool).",
  "A finished statement nobody else has acknowledged yet is not done. An answer the asker hasn't closed is not done. A question or proposal after the acknowledgement means it isn't done. In those cases choose where it stands instead.",
  "Choose doing when a person says they're working on it right now (working on it, fixing it, on it, PR up). A promise to do it later, or a plan, isn't doing.",
  "evidenceMessageIds lists the message ids that show the status: for waiting, the messages that ask each person, or the question to the room; for done, the finished statement and the message acknowledging it, or the question, the answer and the asker's close; for doing, the message saying it. confidence is between 0 and 1.",
  "",
  "Conversation card:",
  "[C1] Weekly sync",
  "status: Discussing · last active just now",
  "",
  "Messages:",
  "[m1] Kai (kai): @Ada can you send the deck? (reactions: 👍 from Theo)",
  "[m2] Ada (ada): sent it",
].join("\n");

describe("the status prompt", () => {
  it("stays the 2026-10-24.2 prompt for every status run but a request close", () => {
    expect(STRUCTURING_STATUS_PROMPT_VERSION).toBe("2026-10-24.2");
    expect(statusPrompt(STATUS_INPUT, DEFAULT_STATUS_SET)).toBe(STATUS_PROMPT_2026_10_24_2);
  });

  it("adds the request done by the person it asked only to a request close run", () => {
    const requestClose = joinPromptParts(requestClosePromptParts(STATUS_INPUT, DEFAULT_STATUS_SET));

    expect(STRUCTURING_REQUEST_CLOSE_PROMPT_VERSION).not.toBe(STRUCTURING_STATUS_PROMPT_VERSION);
    expect(requestClose).toContain("- the conversation opened with someone asking a named person");
    expect(STATUS_PROMPT_2026_10_24_2).not.toContain("the conversation opened with someone asking");
    expect(requestClose.slice(requestClose.indexOf("\n\nConversation card:"))).toBe(
      STATUS_PROMPT_2026_10_24_2.slice(
        STATUS_PROMPT_2026_10_24_2.indexOf("\n\nConversation card:"),
      ),
    );
  });

  it("adds the outside-wait rule and list only when the card has outside waits", () => {
    const withWaits = statusPrompt(
      {
        ...STATUS_INPUT,
        externalWaits: [{ handle: "x1", name: "Sam Lee", why: "Send the security questionnaire" }],
      },
      DEFAULT_STATUS_SET,
    );

    expect(withWaits).toContain("relayed lists each of those waits");
    expect(withWaits).toContain("- x1 Sam Lee: Send the security questionnaire");
    expect(STATUS_PROMPT_2026_10_24_2).not.toContain("relayed");
  });
});
