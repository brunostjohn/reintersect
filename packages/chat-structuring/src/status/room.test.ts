import type { ChatMessage } from "#contract/index";
import { Array } from "effect";
import { describe, expect, it } from "vitest";
import { actOver } from "./acted.ts";
import { cuedRoomAskIds, roomAsks } from "./room.ts";

const START = Date.parse("2026-10-12T09:00:00.000Z");

const say = (
  id: string,
  authorId: string,
  text: string,
  extra: Partial<ChatMessage> = {},
): ChatMessage => ({
  id,
  authorId,
  authorKind: "member",
  createdAt: new Date(START + Number(id.slice(1)) * 60_000).toISOString(),
  text,
  mentions: [],
  references: [],
  attachments: [],
  reactions: [],
  source: "native",
  ...extra,
});

const openIds = (messages: ReadonlyArray<ChatMessage>) =>
  Array.map(roomAsks(actOver(messages)), ({ messageId }) => messageId);

const cuedIds = (messages: ReadonlyArray<ChatMessage>) =>
  cuedRoomAskIds(roomAsks(actOver(messages)));

const ROOM = say("m1", "juno", "does anyone know if railway postgres has pgbouncer built in?");

describe("a question to the room", () => {
  it("is open and cued while nobody else has answered", () => {
    expect(roomAsks(actOver([ROOM]))).toEqual([{ messageId: "m1", askedBy: "juno", cued: true }]);
  });

  it("needs a room cue to count for the rules, but stays open for the status task", () => {
    const plain = [say("m1", "juno", "how do I get pgbouncer on railway?")];

    expect(openIds(plain)).toEqual(["m1"]);
    expect(cuedIds(plain)).toEqual([]);
  });

  it.each([
    "anyone can join the settings review at 4, it's in the big room",
    "someone left the staging flag on again",
    "I asked someone at Railway about it",
  ])("hears no question to the room in %s", (text) => {
    expect(cuedIds([say("m1", "juno", text)])).toEqual([]);
  });

  it.each([
    "ok the pg-boss question. do we move jobs off bullmq or not?",
    "one more: can we show a catching up banner while a reindex runs?",
    "should we ask anyone else before we ship it?",
  ])("leaves a question that puts a choice to the group out: %s", (text) => {
    expect(openIds([say("m1", "kai", text)])).toEqual([]);
  });

  it("keeps a question to the room that only mentions what we can do", () => {
    expect(
      cuedIds([say("m1", "juno", "does anyone know if we can get pgbouncer on railway?")]),
    ).toEqual(["m1"]);
  });

  it("is not a room question once it names a person", () => {
    expect(
      openIds([
        say("m1", "juno", "@Theo does anyone know if railway has pgbouncer?", {
          mentions: ["theo"],
        }),
      ]),
    ).toEqual([]);
  });

  it("clears when someone else replies inline", () => {
    expect(openIds([ROOM, say("m2", "theo", "not built in", { replyToId: "m1" })])).toEqual([]);
  });

  it("clears when someone else answers it", () => {
    expect(openIds([ROOM, say("m2", "theo", "not built in, there's a template though")])).toEqual(
      [],
    );
  });

  it("clears when someone else reacts to it", () => {
    expect(openIds([{ ...ROOM, reactions: [{ emoji: "\u{1F440}", actorIds: ["theo"] }] }])).toEqual(
      [],
    );
  });

  it("stays open through the asker's own messages and reactions", () => {
    expect(
      openIds([
        { ...ROOM, reactions: [{ emoji: "\u{1F64F}", actorIds: ["juno"] }] },
        say("m2", "juno", "we have 40 workers each opening a pool"),
        say("m3", "juno", "it's the reason for the 9am errors"),
      ]),
    ).toEqual(["m1"]);
  });

  it("stays open when the answer that follows is to someone else's newer question", () => {
    expect(
      openIds([
        ROOM,
        say("m2", "mira", "is the digest job still opening its own pool?"),
        say("m3", "kai", "yes, one per worker", { replyToId: "m2" }),
      ]),
    ).toEqual(["m1"]);
  });
});

describe("an answer to a question to the room", () => {
  const ask = say("m1", "juno", "what is the 1-2-3 for new users?");
  const followUp = say("m2", "juno", "for the onboarding email");

  it("clears it when it comes after the asker's own follow-up", () => {
    expect(openIds([ask, followUp])).toEqual(["m1"]);
    expect(
      openIds([
        ask,
        followUp,
        say("m3", "theo", "it's invite your team, connect slack, then ask it anything"),
      ]),
    ).toEqual([]);
  });

  it("clears it from a thread under the question, though it asks something back", () => {
    expect(
      openIds([
        ask,
        followUp,
        say("m3", "theo", "did you see the deck? it's invite, connect, ask", {
          threadRootId: "m1",
        }),
      ]),
    ).toEqual([]);
  });

  it("clears it with an inline reply to the asker's follow-up", () => {
    expect(
      openIds([ask, followUp, say("m3", "theo", "invite, connect, ask", { replyToId: "m2" })]),
    ).toEqual([]);
  });

  it("leaves it open when the next person replies to something else", () => {
    expect(
      openIds([
        say("m0", "kai", "the digest job is down again"),
        ask,
        followUp,
        say("m3", "theo", "restarted it", { replyToId: "m0" }),
      ]),
    ).toEqual(["m1"]);
  });

  it("leaves it open when the next person writes in a thread under something else", () => {
    expect(
      openIds([
        say("m0", "kai", "the digest job is down again"),
        ask,
        followUp,
        say("m3", "theo", "restarted it", { threadRootId: "m0" }),
      ]),
    ).toEqual(["m1"]);
    expect(
      openIds([ask, followUp, say("m3", "theo", "invite, connect, ask", { threadRootId: "m2" })]),
    ).toEqual([]);
  });

  it("never lets an app post clear it, wherever it lands", () => {
    const app = (id: string) =>
      say(id, "github", "PR 2121 merged into main", { authorKind: "app" });

    expect(openIds([ask, app("m2")])).toEqual(["m1"]);
    expect(openIds([ask, followUp, app("m3")])).toEqual(["m1"]);
    expect(openIds([ask, followUp, app("m3"), say("m4", "theo", "invite, connect, ask")])).toEqual(
      [],
    );
  });

  it("clears it when Reintersect answers right after the question", () => {
    expect(
      openIds([
        ask,
        say("m2", "reintersect", "Invite your team, connect Slack, then ask it anything", {
          authorKind: "agent",
        }),
      ]),
    ).toEqual([]);
  });
});

describe("a question that waits on nobody in the room", () => {
  it("is never Reintersect's own question", () => {
    expect(
      openIds([
        say("m1", "reintersect", "Which call should I look in, Tuesday's or the Bramble one?", {
          authorKind: "agent",
        }),
      ]),
    ).toEqual([]);
  });

  it("is never a question to Reintersect", () => {
    expect(
      openIds([say("m1", "bruno", "@Reintersect what did we decide about annual plans?")]),
    ).toEqual([]);
  });
});
