import type { ChatMessage } from "#contract/index";
import { Array, Option } from "effect";
import { describe, expect, it } from "vitest";
import { ASK_ACTS, actOver, followUpPings, hasAnyAct, messageEvidence } from "./acted.ts";

const START = Date.parse("2026-10-12T09:00:00.000Z");

const say = (
  id: string,
  authorId: string,
  text: string,
  extra: Partial<ChatMessage> & { readonly atSeconds?: number } = {},
): ChatMessage => {
  const { atSeconds = 0, ...rest } = extra;

  return {
    id,
    authorId,
    authorKind: "member",
    createdAt: new Date(START + atSeconds * 1000).toISOString(),
    text,
    mentions: [],
    references: [],
    attachments: [],
    reactions: [],
    source: "native",
    ...rest,
  };
};

const ASK = say("m1", "bruno", "anyone know how to fix this?");

const ping = (text: string, atSeconds: number, mentions: ReadonlyArray<string> = ["austin"]) =>
  say("m9", "bruno", text, { atSeconds, mentions });

const addresseesOf = (messages: ReadonlyArray<ChatMessage>, id: string) =>
  Option.match(
    Array.findFirst(actOver(messages), ({ message }) => message.id === id),
    {
      onNone: (): ReadonlyArray<string> => [],
      onSome: ({ addressedTo }) => addressedTo,
    },
  );

describe("a follow-up ping", () => {
  it("addresses the asker's question to the people it mentions", () => {
    const messages = [ASK, ping("@Austin Powers", 20)];

    expect(addresseesOf(messages, "m1")).toEqual(["austin"]);
    expect(followUpPings(actOver(messages))).toEqual([
      { askId: "m1", pingId: "m9", mentions: ["austin"] },
    ]);
  });

  it("counts within two minutes and not after", () => {
    expect(addresseesOf([ASK, ping("@Austin", 120)], "m1")).toEqual(["austin"]);
    expect(addresseesOf([ASK, ping("@Austin", 121)], "m1")).toEqual([]);
  });

  it("doesn't count once someone else has spoken in between", () => {
    const messages = [ASK, say("m2", "mira", "same here", { atSeconds: 10 }), ping("@Austin", 20)];

    expect(addresseesOf(messages, "m1")).toEqual([]);
  });

  it("still counts after more lines from the asker", () => {
    const messages = [
      ASK,
      say("m2", "bruno", "the e2e job on main times out", { atSeconds: 10 }),
      ping("@Austin", 30),
    ];

    expect(addresseesOf(messages, "m1")).toEqual(["austin"]);
  });

  it("takes a mention with up to four words, but not a longer message", () => {
    expect(addresseesOf([ASK, ping("@Austin see the thread above", 20)], "m1")).toEqual(["austin"]);
    expect(addresseesOf([ASK, ping("@Austin see the long thread above", 20)], "m1")).toEqual([]);
  });

  it("doesn't attach a follow-up that asks something of its own", () => {
    const messages = [ASK, ping("@Austin can you look?", 20)];

    expect(addresseesOf(messages, "m1")).toEqual([]);
    expect(addresseesOf(messages, "m9")).toEqual(["austin"]);
  });

  it("needs a mention of someone other than the asker", () => {
    expect(addresseesOf([ASK, ping("@Bruno", 20, ["bruno"])], "m1")).toEqual([]);
    expect(addresseesOf([ASK, ping("bump", 20, [])], "m1")).toEqual([]);
  });

  it("needs an ask before it", () => {
    const statement = say("m1", "bruno", "deploy is out");

    expect(followUpPings(actOver([statement, ping("@Austin", 20)]))).toEqual([]);
  });
});

const actedIn = (messages: ReadonlyArray<ChatMessage>, id: string) =>
  Option.getOrThrow(Array.findFirst(actOver(messages), ({ message }) => message.id === id));

const PRICING_NOTES = say("m1", "austin", "the pricing call notes are in the drive");

describe("an ask to Reintersect", () => {
  it("addresses Reintersect, not the person who spoke before, when only the text names it", () => {
    const ask = say(
      "m2",
      "bruno",
      "@Reintersect can you find in some transcript what we said about annual plans?",
      { atSeconds: 30 },
    );

    expect(addresseesOf([PRICING_NOTES, ask], "m2")).toEqual(["reintersect"]);
  });

  it("leaves out the author of the message it replies to", () => {
    const ask = say("m2", "bruno", "@Reintersect can you summarise this?", {
      atSeconds: 30,
      replyToId: "m1",
    });

    expect(addresseesOf([PRICING_NOTES, ask], "m2")).toEqual(["reintersect"]);
  });

  it("keeps the people it mentions beside Reintersect", () => {
    const ask = say("m2", "bruno", "@Reintersect and @Kai can you check the export?", {
      atSeconds: 30,
      mentions: ["kai"],
    });

    expect(addresseesOf([PRICING_NOTES, ask], "m2")).toEqual(["reintersect", "kai"]);
  });

  it("doesn't read an email address as a mention", () => {
    const ask = say("m2", "bruno", "can you send it to bruno@reintersect.com?", { atSeconds: 30 });

    expect(addresseesOf([PRICING_NOTES, ask], "m2")).toEqual(["austin"]);
  });

  it("gives the status machine nobody to wait on", () => {
    const ask = say("m2", "bruno", "@Reintersect can you find what we said about annual plans?", {
      atSeconds: 30,
    });

    expect(messageEvidence(actedIn([PRICING_NOTES, ask], "m2")).addressedTo).toEqual([]);
  });
});

describe("a message from Reintersect", () => {
  const question = say("m1", "fabia", "what did we decide on the trial length?");
  const agent = (text: string, extra: Partial<ChatMessage> = {}) =>
    say("m2", "reintersect", text, { atSeconds: 40, authorKind: "agent", ...extra });

  it("gives the status machine nobody to wait on when it answers someone", () => {
    const inline = agent(
      "You settled on 14 days in Tuesday's call. Want me to add it to the pricing doc?",
      { replyToId: "m1" },
    );
    const threaded = agent("You settled on 14 days. Want me to add it to the pricing doc?", {
      threadRootId: "m1",
    });

    expect(messageEvidence(actedIn([question, inline], "m2")).addressedTo).toEqual([]);
    expect(messageEvidence(actedIn([question, threaded], "m2")).addressedTo).toEqual([]);
  });

  it("still gives the status machine a person it asks by mention", () => {
    const asked = agent("@Kai can you confirm the trial is 14 days in billing?", {
      mentions: ["kai"],
    });

    expect(messageEvidence(actedIn([question, asked], "m2")).addressedTo).toEqual(["kai"]);
  });
});

describe("a quote", () => {
  const prominent = say(
    "m1",
    "fabia",
    "can we make the upgrade button more prominent on the pricing page?",
  );
  const lost = say("m2", "aman", "agreed, it gets lost next to the plan cards", {
    atSeconds: 30,
  });

  it("doesn't address the quoted author or take on their question", () => {
    const quoted = say(
      "m2",
      "aman",
      "can we make the upgrade button more prominent on the pricing page? yes, it gets lost next to the plan cards",
      { atSeconds: 30, replyToId: "m1" },
    );
    const entry = actedIn([prominent, quoted], "m2");

    expect(entry.addressedTo).toEqual([]);
    expect(hasAnyAct(entry, ASK_ACTS)).toBe(false);
  });

  it("addresses only the person the quoter names", () => {
    const named = say(
      "m3",
      "bruno",
      "more prominent on the pricing page? @Aman how more prominent?",
      { atSeconds: 60, replyToId: "m1", mentions: ["aman"] },
    );
    const unnamed = say("m3", "bruno", "more prominent on the pricing page? how more prominent?", {
      atSeconds: 60,
      replyToId: "m1",
    });

    expect(addresseesOf([prominent, lost, named], "m3")).toEqual(["aman"]);
    expect(addresseesOf([prominent, lost, unnamed], "m3")).toEqual([]);
  });

  it("is a reply when it repeats fewer than four words of the message", () => {
    const stuck = say("m1", "kai", "the deploy queue is stuck again");
    const reply = say("m2", "ada", "stuck again? can you restart it", {
      atSeconds: 30,
      replyToId: "m1",
    });

    expect(addresseesOf([stuck, reply], "m2")).toEqual(["kai"]);
  });
});

describe("an ask that names someone while replying to someone else", () => {
  it("addresses only the person it names", () => {
    const report = say("m1", "ada", "the export times out for Bramble");
    const ask = say("m2", "juno", "@Kai can you look at the export timeout?", {
      atSeconds: 30,
      replyToId: "m1",
      mentions: ["kai"],
    });

    expect(addresseesOf([report, ask], "m2")).toEqual(["kai"]);
  });
});
