import type { ChatMessage, SettledProposal } from "#contract/index";
import { describe, expect, it } from "vitest";
import { actOver } from "./acted.ts";
import { closesFulfilledRequest, settledViolations, statusViolations } from "./checks.ts";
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
    expect(status("decided", [], ["m1"])).toEqual(["notInferable"]);
    expect(status("quiet", [], ["m1"])).toEqual(["notInferable"]);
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

const work = (
  statusId: string,
  messages: ReadonlyArray<ChatMessage>,
  evidence: ReadonlyArray<string>,
) =>
  statusViolations({
    output: {
      statusId,
      waitingOn: [],
      waitingOnRoom: false,
      evidenceMessageIds: evidence,
      confidence: 0.9,
    },
    statusSet: DEFAULT_STATUS_SET,
    messages,
  });

const FIXED = [
  say("f1", "rafe", "images are blurry until you open them"),
  say("f2", "rafe", "thumbnail fix is live, images are sharp now"),
  say("f3", "tove", "oh nice"),
] as const;

const TESTFLIGHT = [
  say("t1", "odile", "can you add me to the testflight?"),
  say("t2", "rafe", "u r on the testflight", { replyToId: "t1" }),
  say("t3", "odile", "ty"),
] as const;

describe("status output checks for done", () => {
  it("accepts a finished statement acknowledged by someone else", () => {
    expect(work("done", FIXED, ["f2", "f3"])).toEqual([]);
  });

  it("accepts an acknowledging reaction from someone else instead of a message", () => {
    const reacted = say("f2", "rafe", "thumbnail fix is live", {
      reactions: [{ emoji: "🙌", actorIds: ["tove"] }],
    });
    const ownReaction = say("f2", "rafe", "thumbnail fix is live", {
      reactions: [{ emoji: "🙌", actorIds: ["rafe"] }],
    });

    expect(work("done", [reacted], ["f2"])).toEqual([]);
    expect(work("done", [ownReaction], ["f2"])).toEqual(["doneWithoutAck"]);
  });

  it("accepts the asker closing someone else's answer to their question", () => {
    expect(work("done", TESTFLIGHT, ["t1", "t2", "t3"])).toEqual([]);
  });

  it("lets an acknowledgement or answer respond to a burst of messages from one person", () => {
    const sorted = [
      say("s1", "rafe", "sorted the migrations btw"),
      say("s2", "rafe", "pr is here"),
      say("s3", "tove", "ty"),
    ];
    const asked = [
      TESTFLIGHT[0],
      say("t4", "odile", "same email as slack"),
      say("t2", "rafe", "u r on the testflight"),
      TESTFLIGHT[2],
    ];

    expect(work("done", sorted, ["s1", "s3"])).toEqual([]);
    expect(work("done", asked, ["t1", "t2", "t3"])).toEqual([]);
  });

  it("accepts Reintersect's own answer acknowledged by the person who asked", () => {
    const answered = [
      say("q1", "ada", "@reintersect how many paying seats do we have?", {
        mentions: ["reintersect"],
      }),
      say("q2", "reintersect", "212 paying seats as of this morning", {
        authorKind: "agent",
        replyToId: "q1",
      }),
      say("q3", "ada", "thanks"),
    ];

    expect(work("done", answered, ["q2", "q3"])).toEqual([]);
  });

  it("flags done with no finished statement or answered question cited", () => {
    expect(work("done", FIXED, ["f1", "f3"])).toEqual(["doneWithoutFinish"]);
    expect(
      work(
        "done",
        [say("p1", "ada", "ship it friday?"), say("p2", "kai", "yes"), say("p3", "ada", "great")],
        ["p1", "p2", "p3"],
      ),
    ).toEqual(["doneWithoutFinish"]);
  });

  it("flags done with no acknowledgement from someone else that answers the statement", () => {
    expect(work("done", FIXED, ["f2"])).toEqual(["doneWithoutAck"]);
    expect(work("done", [...FIXED.slice(0, 2), say("f3", "rafe", "nice")], ["f2", "f3"])).toEqual([
      "doneWithoutAck",
    ]);
    expect(
      work("done", [...FIXED, say("f4", "tove", "nice, is it on android too?")], ["f2", "f4"]),
    ).toEqual(["doneWithoutAck"]);
  });

  it("needs the acknowledgement to answer the finished statement", () => {
    const interrupted = [
      FIXED[1],
      say("f5", "cosmo", "the pricing page copy is ready"),
      say("f6", "tove", "nice"),
    ];
    const replied = [...interrupted.slice(0, 2), say("f6", "tove", "nice", { replyToId: "f2" })];

    expect(work("done", interrupted, ["f2", "f6"])).toEqual(["doneWithoutAck"]);
    expect(work("done", replied, ["f2", "f6"])).toEqual([]);
  });

  it("needs the person who asked to close an answered question", () => {
    expect(work("done", TESTFLIGHT, ["t1", "t2"])).toEqual(["doneWithoutAck"]);
    expect(
      work("done", [...TESTFLIGHT.slice(0, 2), say("t3", "cosmo", "ty")], ["t1", "t2", "t3"]),
    ).toEqual(["doneWithoutAck"]);
  });

  it("flags done when a question or proposal came after the acknowledgement", () => {
    expect(
      work("done", [...FIXED, say("f4", "odile", "does it work on android?")], ["f2", "f3"]),
    ).toEqual(["doneReopened"]);
  });
});

const REQUESTED = [
  say("o1", "odile", "@rafe can you add me to the testflight?", { mentions: ["rafe"] }),
  say("o2", "rafe", "u r on the testflight"),
] as const;

describe("status output checks for a request done by the person it asked", () => {
  const requested = (messages: ReadonlyArray<ChatMessage>, evidence: ReadonlyArray<string>) =>
    statusViolations({
      output: {
        statusId: "done",
        waitingOn: [],
        waitingOnRoom: false,
        evidenceMessageIds: evidence,
        confidence: 0.9,
      },
      statusSet: DEFAULT_STATUS_SET,
      messages,
      closesRequest: true,
    });

  it("accepts the reply as the close when the request opened the conversation", () => {
    const pinged = [
      say("o1", "odile", "can you add me to the testflight?"),
      say("o0", "odile", "@rafe", { mentions: ["rafe"] }),
      REQUESTED[1],
    ];

    expect(requested(REQUESTED, ["o1", "o2"])).toEqual([]);
    expect(requested(pinged, ["o1", "o0", "o2"])).toEqual([]);
  });

  it("needs the request to open the conversation", () => {
    expect(
      requested(
        [say("o0", "tove", "the beta build is up for the team"), ...REQUESTED],
        ["o1", "o2"],
      ),
    ).toEqual(["doneWithoutAck"]);
  });

  it("needs a request, not a question, and the reply from the person it asked", () => {
    const asked = [
      say("o1", "odile", "@rafe is the beta on the testflight yet?", { mentions: ["rafe"] }),
      say("o2", "rafe", "yes it went up this morning"),
    ];

    expect(requested(asked, ["o1", "o2"])).toEqual(["doneWithoutAck"]);
    expect(
      requested([REQUESTED[0], say("o2", "tove", "u r on the testflight")], ["o1", "o2"]),
    ).toEqual(["doneWithoutAck"]);
  });

  it("leaves the reply without a close everywhere else", () => {
    expect(work("done", REQUESTED, ["o1", "o2"])).toEqual(["doneWithoutAck"]);
  });

  it("flags done when a question came after the reply", () => {
    expect(
      requested([...REQUESTED, say("o3", "odile", "can you add Cosmo too?")], ["o1", "o2"]),
    ).toEqual(["doneReopened"]);
  });

  interface ClosesOptions {
    readonly messages: ReadonlyArray<ChatMessage>;
    readonly evidence: ReadonlyArray<string>;
    readonly replyIds: ReadonlyArray<string>;
  }

  const closes = ({ messages, evidence, replyIds }: ClosesOptions) =>
    closesFulfilledRequest({
      output: {
        statusId: "done",
        waitingOn: [],
        waitingOnRoom: false,
        evidenceMessageIds: evidence,
        confidence: 0.9,
      },
      statusSet: DEFAULT_STATUS_SET,
      acted: actOver(messages),
      replyIds,
    });

  it("tells a done request apart from the other ways to Done", () => {
    expect(closes({ messages: REQUESTED, evidence: ["o1", "o2"], replyIds: ["o2"] })).toBe(true);
    expect(
      closes({ messages: TESTFLIGHT, evidence: ["t1", "t2", "t3"], replyIds: ["t2", "t3"] }),
    ).toBe(false);
    expect(closes({ messages: FIXED, evidence: ["f2", "f3"], replyIds: ["f3"] })).toBe(false);
    expect(
      closes({
        messages: [...REQUESTED, say("o3", "odile", "can you add Cosmo too?")],
        evidence: ["o1", "o2"],
        replyIds: ["o2"],
      }),
    ).toBe(false);
  });

  it("closes only on the reply that asked the status task, never an older pair", () => {
    const handedOn = [
      ...REQUESTED,
      say("o3", "odile", "@tove please check the build", { mentions: ["tove"] }),
      say("o4", "tove", "sure"),
    ];

    expect(closes({ messages: REQUESTED, evidence: ["o1", "o2"], replyIds: ["o9"] })).toBe(false);
    expect(closes({ messages: handedOn, evidence: ["o1", "o2"], replyIds: ["o4"] })).toBe(false);
    expect(closes({ messages: handedOn, evidence: ["o1", "o2"], replyIds: ["o2"] })).toBe(false);
    expect(closes({ messages: handedOn, evidence: ["o3", "o4"], replyIds: ["o4"] })).toBe(false);
  });

  it("never takes a bare yes as the request done", () => {
    const asked = say("w1", "mira", "@theo can you read the welcome email copy before 5?", {
      mentions: ["theo"],
    });

    expect(
      closes({
        messages: [asked, say("w2", "theo", "yes!")],
        evidence: ["w1", "w2"],
        replyIds: ["w2"],
      }),
    ).toBe(false);
    expect(
      closes({
        messages: [asked, say("w2", "theo", "ok")],
        evidence: ["w1", "w2"],
        replyIds: ["w2"],
      }),
    ).toBe(false);
    expect(
      closes({
        messages: [asked, say("w2", "theo", "yes, read it, all good, done")],
        evidence: ["w1", "w2"],
        replyIds: ["w2"],
      }),
    ).toBe(true);
  });
});

describe("status output checks for doing", () => {
  it("accepts a person saying they're doing the work now", () => {
    expect(work("doing", [say("d1", "rafe", "it's the safe area inset. fixing")], ["d1"])).toEqual(
      [],
    );
    expect(work("doing", [say("d1", "cosmo", "on it")], ["d1"])).toEqual([]);
  });

  it("flags a promise for later, Reintersect's own on it and a blocked on it", () => {
    expect(work("doing", [say("d1", "rafe", "I'll fix it tomorrow")], ["d1"])).toEqual([
      "doingWithoutWork",
    ]);
    expect(
      work("doing", [say("d1", "reintersect", "On it.", { authorKind: "agent" })], ["d1"]),
    ).toEqual(["doingWithoutWork"]);
    expect(
      work("doing", [say("d1", "ada", "still need the number, they're blocked on it")], ["d1"]),
    ).toEqual(["doingWithoutWork"]);
  });

  it("flags doing once the same person said it's finished", () => {
    expect(
      work("doing", [say("d1", "rafe", "fixing"), say("d2", "rafe", "fixed, it's live")], ["d1"]),
    ).toEqual(["doingFinished"]);
  });
});

describe("settled output checks", () => {
  const settled = (proposals: ReadonlyArray<Partial<SettledProposal>>) =>
    settledViolations({
      output: {
        proposals: proposals.map((overrides) => ({
          proposalId: "m1",
          kind: "plan" as const,
          commits: true,
          acceptanceIds: ["m4"],
          objectionIds: [],
          statement: "Restart the deploy queue",
          ...overrides,
        })),
      },
      messages: MESSAGES,
    });

  it("passes a well formed answer, and an empty one", () => {
    expect(settled([{}])).toEqual([]);
    expect(settled([])).toEqual([]);
  });

  it("flags a message id that isn't in the transcript", () => {
    expect(settled([{ proposalId: "m9" }])).toEqual(["unknownMessage"]);
    expect(settled([{ acceptanceIds: ["m9"] }])).toEqual(["unknownMessage"]);
    expect(settled([{ objectionIds: ["m9"] }])).toEqual(["unknownMessage"]);
  });

  it("flags more proposals than the answer may list", () => {
    expect(
      settled([
        {},
        { proposalId: "m2", acceptanceIds: [] },
        { proposalId: "m3", acceptanceIds: [] },
        { proposalId: "m4", acceptanceIds: [] },
      ]),
    ).toEqual(["tooManyProposals"]);
  });

  it("flags a proposal listed twice", () => {
    expect(settled([{}, { kind: "opinion" }])).toEqual(["duplicateProposal"]);
  });

  it("flags an acceptance or objection that isn't after its proposal", () => {
    expect(settled([{ proposalId: "m4", acceptanceIds: ["m1"] }])).toEqual(["notAfterProposal"]);
    expect(settled([{ objectionIds: ["m1"] }])).toEqual(["notAfterProposal"]);
  });

  it("flags an empty statement", () => {
    expect(settled([{ statement: " " }])).toEqual(["emptyStatement"]);
  });

  it("leaves judgement to the code gate: a proposer's own acceptance or a non-committing kind is no problem", () => {
    expect(settled([{ acceptanceIds: [] }])).toEqual([]);
    expect(settled([{ kind: "joke", commits: true }])).toEqual([]);
  });
});
