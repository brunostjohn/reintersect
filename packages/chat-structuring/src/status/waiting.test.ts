import type { ChatMessage } from "#contract/index";
import type { CitedWaitingOptions } from "./waiting.ts";
import { Array } from "effect";
import { describe, expect, it } from "vitest";
import { actOver } from "./acted.ts";
import { citedWaitingSince, deriveWaitingOn } from "./waiting.ts";

const START = Date.parse("2026-10-05T09:00:00.000Z");

const at = (minutes: number) => START + minutes * 60_000;

const say = (
  id: string,
  authorId: string,
  text: string,
  extra: Partial<ChatMessage> = {},
): ChatMessage => ({
  id,
  authorId,
  authorKind: "member",
  createdAt: new Date(at(Number(id.slice(1)))).toISOString(),
  text,
  mentions: [],
  references: [],
  attachments: [],
  reactions: [],
  source: "native",
  ...extra,
});

const waitingOver = (messages: ReadonlyArray<ChatMessage>) => deriveWaitingOn(actOver(messages));

const ASK = say("m1", "ada", "@kai what are the public API limits for Bramble?", {
  mentions: ["kai"],
});

describe("waiting on", () => {
  it("waits on the person a question is addressed to, with the question as evidence", () => {
    const { waitingOn, evidence } = waitingOver([ASK, say("m2", "theo", "Bramble asked again")]);

    expect(waitingOn).toEqual(["kai"]);
    expect(evidence).toEqual([{ personId: "kai", messageIds: ["m1"] }]);
  });

  it("clears when the person replies or reacts, but not when someone answers for them", () => {
    expect(waitingOver([ASK, say("m2", "kai", "600 a minute per key")]).waitingOn).toEqual([]);
    expect(
      waitingOver([{ ...ASK, reactions: [{ emoji: "\u{1F440}", actorIds: ["kai"] }] }]).waitingOn,
    ).toEqual([]);
    expect(
      waitingOver([ASK, say("m2", "juno", "I think it is 600 a minute, Kai can confirm")])
        .waitingOn,
    ).toEqual(["kai"]);
  });

  it("clears on a reaction to a later message", () => {
    const answer = say("m2", "juno", "it is 600 a minute", {
      reactions: [{ emoji: "\u{1F44D}", actorIds: ["kai"] }],
    });

    expect(waitingOver([ASK, answer]).waitingOn).toEqual([]);
  });

  it("waits on no person for a question to the whole room, and on the room instead", () => {
    const { waitingOn, roomAsks } = waitingOver([
      say("m1", "juno", "does anyone know if Railway Postgres has pgbouncer?"),
    ]);

    expect(waitingOn).toEqual([]);
    expect(roomAsks).toEqual([{ messageId: "m1", askedBy: "juno", cued: true }]);
  });

  it("waits on the person a follow-up ping names, with the ask and the ping as evidence", () => {
    const ask = say("m1", "bruno", "anyone know how to fix this?");
    const ping = say("m2", "bruno", "@Austin Powers", { mentions: ["austin"] });
    const { waitingOn, evidence, roomAsks } = waitingOver([ask, ping]);

    expect(waitingOn).toEqual(["austin"]);
    expect(evidence).toEqual([{ personId: "austin", messageIds: ["m1", "m2"] }]);
    expect(roomAsks).toEqual([]);
  });

  it("clears the pinged person the normal way", () => {
    const ask = say("m1", "bruno", "anyone know how to fix this?");
    const ping = say("m2", "bruno", "@Austin Powers", { mentions: ["austin"] });

    expect(
      waitingOver([ask, ping, say("m3", "austin", "the lock row never got released")]).waitingOn,
    ).toEqual([]);
    expect(
      waitingOver([ask, { ...ping, reactions: [{ emoji: "\u{1F440}", actorIds: ["austin"] }] }])
        .waitingOn,
    ).toEqual([]);
  });

  it("doesn't wait on the asker when the answer asks something back", () => {
    const asked = say("m1", "kai", "@Theo did you change the sender name in Loops?", {
      mentions: ["theo"],
    });
    const answer = say("m2", "theo", 'yes, to "Reintersect team". was that bad?', {
      replyToId: "m1",
    });

    expect(waitingOver([asked]).waitingOn).toEqual(["theo"]);
    expect(waitingOver([asked, answer]).waitingOn).toEqual([]);
  });

  it("keeps the room wait when the ping comes more than two minutes later", () => {
    const ask = say("m1", "bruno", "anyone know how to fix this?");
    const late = say("m4", "bruno", "@Austin", { mentions: ["austin"] });
    const { waitingOn, roomAsks } = waitingOver([ask, late]);

    expect(waitingOn).toEqual([]);
    expect(Array.map(roomAsks, ({ messageId }) => messageId)).toEqual(["m1"]);
  });

  it("follows a hand-off to the next person", () => {
    const { waitingOn, asks } = waitingOver([
      say("m1", "ada", "@theo can you send the webhook logs?", { mentions: ["theo"] }),
      say("m2", "theo", "@mira can you grab these, I'm out today", { mentions: ["mira"] }),
    ]);

    expect(waitingOn).toEqual(["mira"]);
    expect(Array.map(asks, ({ messageId }) => messageId)).toEqual(["m2"]);
  });

  it("treats a reply to a message as addressed to its author", () => {
    const messages = [
      say("m1", "kai", "the deploy queue is stuck again"),
      say("m2", "juno", "unrelated: lunch at 1"),
      say("m3", "theo", "nothing here"),
      say("m4", "noor", "still here"),
      say("m5", "ada", "can you restart it?", { replyToId: "m1" }),
    ];

    expect(waitingOver(messages).waitingOn).toEqual(["kai"]);
  });
});

describe("an ask the status task cites after an agreement", () => {
  const agreement = [
    say("m1", "theo", "second para is long, cut the bit about Slack import?"),
    say("m2", "mira", "cut it. also moved the button up"),
    say("m3", "theo", "perfect"),
  ];
  const lastLook = say("m5", "mira", "@Ada one last look? then I'll schedule it", {
    mentions: ["ada"],
  });
  const deadline = say(
    "m6",
    "ada",
    "policies are 9/15 done. @Juno what's the deadline Northvale gave",
    { mentions: ["juno"] },
  );
  const citedOver = (
    messages: ReadonlyArray<ChatMessage>,
    cited: Pick<CitedWaitingOptions, "waitingOn" | "evidenceMessageIds">,
  ) => citedWaitingSince({ acted: actOver(messages), sinceMs: at(3), ...cited });

  it("waits on the person a cited message asks, though the rules miss the ask", () => {
    expect(waitingOver([...agreement, lastLook]).waitingOn).toEqual([]);
    expect(waitingOver([...agreement, deadline]).waitingOn).toEqual([]);
    expect(
      citedOver([...agreement, lastLook], { waitingOn: ["ada"], evidenceMessageIds: ["m5"] }),
    ).toEqual([{ personId: "ada", messageIds: ["m5"] }]);
    expect(
      citedOver([...agreement, deadline], { waitingOn: ["juno"], evidenceMessageIds: ["m6"] }),
    ).toEqual([{ personId: "juno", messageIds: ["m6"] }]);
  });

  it("drops an ask from before the agreement and one the person already answered", () => {
    const early = say("m0", "mira", "@Ada can you check the button copy too", {
      mentions: ["ada"],
    });
    const answer = say("m7", "juno", "they haven't sent one yet", { replyToId: "m6" });

    expect(
      citedOver([early, ...agreement], { waitingOn: ["ada"], evidenceMessageIds: ["m0"] }),
    ).toEqual([]);
    expect(
      citedOver([...agreement, deadline, answer], {
        waitingOn: ["juno"],
        evidenceMessageIds: ["m6"],
      }),
    ).toEqual([]);
  });

  it("drops a person a cited reply only answers", () => {
    const scheduled = say("m6", "ada", "the welcome email is scheduled for 9am");
    const thanks = say("m7", "mira", "great, thanks", { replyToId: "m6" });

    expect(
      citedOver([...agreement, scheduled, thanks], {
        waitingOn: ["ada"],
        evidenceMessageIds: ["m7"],
      }),
    ).toEqual([]);
  });

  it("drops a person the cited message doesn't address", () => {
    expect(
      citedOver([...agreement, lastLook], { waitingOn: ["theo"], evidenceMessageIds: ["m5"] }),
    ).toEqual([]);
  });
});
