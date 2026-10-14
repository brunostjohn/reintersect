import type { ChatMessage } from "#contract/index";
import { describe, expect, it } from "vitest";
import { settledViolations, statusViolations } from "./checks.ts";
import { DEFAULT_STATUS_SET } from "./phases.ts";

const say = (
  id: string,
  authorId: string,
  text: string,
  extra: Partial<ChatMessage> = {},
): ChatMessage => ({
  id,
  authorId,
  authorKind: "member",
  createdAt: "2026-10-05T09:00:00.000Z",
  text,
  mentions: [],
  references: [],
  attachments: [],
  reactions: [],
  source: "native",
  ...extra,
});

const MESSAGES = [
  say("m1", "kai", "the deploy queue is stuck"),
  say("m2", "ada", "can you restart it?", { replyToId: "m1" }),
  say("m3", "theo", "@juno can you check the logs?", { mentions: ["juno"] }),
  say("m4", "juno", "sounds good"),
] as const;

const status = (
  statusId: string,
  waitingOn: ReadonlyArray<string>,
  evidence: ReadonlyArray<string>,
) =>
  statusViolations({
    output: {
      statusId,
      waitingOn,
      waitingOnRoom: false,
      evidenceMessageIds: evidence,
      confidence: 0.9,
    },
    statusSet: DEFAULT_STATUS_SET,
    messages: MESSAGES,
  });

const ROOM = [
  say("r1", "theo", "the e2e job on main keeps timing out"),
  say("r2", "theo", "anyone know how to fix this?"),
  say("r3", "theo", "can you look at the logs?"),
  say("r4", "mira", "is the runner out of memory again?"),
  say("r5", "ada", "it is, I bumped it", { replyToId: "r4" }),
] as const;

const roomStatus = (
  statusId: string,
  evidence: ReadonlyArray<string>,
  waitingOn: ReadonlyArray<string> = [],
) =>
  statusViolations({
    output: {
      statusId,
      waitingOn,
      waitingOnRoom: true,
      evidenceMessageIds: evidence,
      confidence: 0.9,
    },
    statusSet: DEFAULT_STATUS_SET,
    messages: ROOM,
  });

describe("status output checks", () => {
  it("accepts waiting when the evidence replies to or mentions each person", () => {
    expect(status("waiting", ["kai", "juno"], ["m2", "m3"])).toEqual([]);
  });

  it("flags waiting evidence that never reaches the person", () => {
    expect(status("waiting", ["theo"], ["m2"])).toEqual(["evidenceMissesPerson"]);
  });

  it("flags statuses the model may not set, unknown ids and mismatched people", () => {
    expect(status("done", [], ["m1"])).toEqual(["notInferable"]);
    expect(status("blocked", [], [])).toEqual(["unknownStatus"]);
    expect(status("waiting", [], ["m2"])).toEqual(["waitingWithoutPeople"]);
    expect(status("discussing", ["kai"], ["m9"])).toEqual([
      "peopleWithoutWaiting",
      "unknownEvidence",
    ]);
  });
});

describe("status output checks on replies", () => {
  const replies = [
    say("p1", "ada", "@mira you're around the whole time right?", { mentions: ["mira"] }),
    say("p2", "mira", "yes but I'm not touching prod alone, pair me with someone", {
      replyToId: "p1",
    }),
    say("p3", "mira", "who has the pager key?", { replyToId: "p1" }),
  ] as const;
  const waitingOnAda = (evidence: ReadonlyArray<string>) =>
    statusViolations({
      output: {
        statusId: "waiting",
        waitingOn: ["ada"],
        waitingOnRoom: false,
        evidenceMessageIds: evidence,
        confidence: 0.9,
      },
      statusSet: DEFAULT_STATUS_SET,
      messages: replies,
    });

  it("flags a reply that only answers the person as evidence of waiting on them", () => {
    expect(waitingOnAda(["p2"])).toEqual(["evidenceMissesPerson"]);
  });

  it("accepts a reply that asks the person something", () => {
    expect(waitingOnAda(["p3"])).toEqual([]);
  });

  it("flags an answer that only asks something back", () => {
    expect(
      statusViolations({
        output: {
          statusId: "waiting",
          waitingOn: ["kai"],
          waitingOnRoom: false,
          evidenceMessageIds: ["b2"],
          confidence: 0.9,
        },
        statusSet: DEFAULT_STATUS_SET,
        messages: [
          say("b1", "kai", "@theo did you change the sender name in Loops?", {
            mentions: ["theo"],
          }),
          say("b2", "theo", 'yes, to "Reintersect team". was that bad?', { replyToId: "b1" }),
        ],
      }),
    ).toEqual(["evidenceMissesPerson"]);
  });

  it("flags a room wait on a question that puts a choice to the group", () => {
    expect(
      statusViolations({
        output: {
          statusId: "waiting",
          waitingOn: [],
          waitingOnRoom: true,
          evidenceMessageIds: ["g1"],
          confidence: 0.9,
        },
        statusSet: DEFAULT_STATUS_SET,
        messages: [say("g1", "kai", "do we move jobs off bullmq or not?")],
      }),
    ).toEqual(["roomWithoutOpenAsk"]);
  });
});

describe("status output checks for a question to the room", () => {
  it("accepts a room wait whose evidence is an unanswered ask to nobody", () => {
    expect(roomStatus("waiting", ["r2"])).toEqual([]);
    expect(roomStatus("waiting", ["r1", "r3"])).toEqual([]);
  });

  it("flags a room wait without an open unaddressed ask in its evidence", () => {
    expect(roomStatus("waiting", ["r1"])).toEqual(["roomWithoutOpenAsk"]);
    expect(roomStatus("waiting", ["r4"])).toEqual(["roomWithoutOpenAsk"]);
    expect(roomStatus("waiting", [])).toEqual(["roomWithoutOpenAsk"]);
  });

  it("flags a room flag on a status that isn't waiting", () => {
    expect(roomStatus("discussing", ["r2"])).toEqual(["roomWithoutWaiting"]);
  });

  it("lets a named person take precedence over the room flag", () => {
    expect(
      statusViolations({
        output: {
          statusId: "waiting",
          waitingOn: ["mira"],
          waitingOnRoom: true,
          evidenceMessageIds: ["r6"],
          confidence: 0.9,
        },
        statusSet: DEFAULT_STATUS_SET,
        messages: [
          ...ROOM,
          say("r6", "theo", "@mira can you check the runner?", { mentions: ["mira"] }),
        ],
      }),
    ).toEqual([]);
  });
});

describe("settled output checks", () => {
  const settled = (evidence: ReadonlyArray<string>, confidence = 0.9, agreed = true) =>
    settledViolations({
      output: {
        agreed,
        statement: "Restart the deploy queue",
        evidenceMessageIds: evidence,
        confidence,
      },
      messages: MESSAGES,
    });

  it("needs evidence from someone other than the proposer", () => {
    expect(settled(["m1", "m4"])).toEqual([]);
    expect(settled(["m1"])).toEqual(["onlyProposer"]);
    expect(settled([])).toEqual(["noEvidence", "onlyProposer"]);
  });

  it("counts an agreeing reaction from someone else on a cited message, never the proposer's own", () => {
    const reacted = (emoji: string, actorIds: ReadonlyArray<string>) =>
      settledViolations({
        output: {
          agreed: true,
          statement: "Restart the deploy queue",
          evidenceMessageIds: ["m1"],
          confidence: 0.9,
        },
        messages: [
          say("m1", "kai", "the deploy queue is stuck", { reactions: [{ emoji, actorIds }] }),
        ],
      });

    expect(reacted("\u{1F44D}", ["ada"])).toEqual([]);
    expect(reacted("\u{1F44D}", ["kai"])).toEqual(["onlyProposer"]);
    expect(reacted("\u{1F602}", ["ada"])).toEqual(["onlyProposer"]);
  });

  it("flags unknown evidence and low confidence, and ignores a no", () => {
    expect(settled(["m1", "m9", "m4"], 0.5)).toEqual(["unknownEvidence", "belowConfidence"]);
    expect(settled([], 0.1, false)).toEqual([]);
  });
});
