import type { ChatMessage } from "#contract/index";
import { Array, Option } from "effect";
import { describe, expect, it } from "vitest";
import { actOver, followUpPings } from "./acted.ts";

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
