import type { SettledProposal } from "@reintersect/chat-structuring/contract";
import type { CardState } from "#circleChat/cards/types";
import { describe, expect, it } from "@effect/vitest";
import { actOver, DEFAULT_STATUS_SET } from "@reintersect/chat-structuring/status";
import { Array, Option } from "effect";
import {
  isLineDue,
  isShortLine,
  LINE_RESTATES_TITLE,
  lineProblems,
  needsStatusModel,
  settledProblems,
  shouldRetitle,
  statusProblems,
  titleProblems,
  waitedOnReplies,
} from "#circleChat/cards/gates";
import { BASE_MS, chatMessage, minutesAfter } from "#circleChat/testFixtures";

const MINUTE = 60_000;

const machineTitled: Pick<CardState, "titleSource" | "titleText"> = {
  titleSource: "machine",
  titleText: "Pricing page launch",
};

describe("shouldRetitle", () => {
  it("never touches a person's title", () => {
    expect(
      shouldRetitle({
        state: { ...machineTitled, titleSource: "person" },
        messageCount: 100,
        baseline: Option.none(),
        nowMs: BASE_MS + 60 * MINUTE,
      }),
    ).toBe(false);
  });

  it("titles an untitled conversation straight away", () => {
    expect(
      shouldRetitle({
        state: { ...machineTitled, titleText: " " },
        messageCount: 1,
        baseline: Option.none(),
        nowMs: BASE_MS,
      }),
    ).toBe(true);
  });

  it("retitles once the message count doubles and two minutes have passed", () => {
    const baseline = Option.some({ messageCount: 4, atMs: BASE_MS });
    const retitle = (messageCount: number, minutes: number) =>
      shouldRetitle({
        state: machineTitled,
        messageCount,
        baseline,
        nowMs: BASE_MS + minutes * MINUTE,
      });

    expect(retitle(7, 10)).toBe(false);
    expect(retitle(8, 1)).toBe(false);
    expect(retitle(8, 2)).toBe(true);
  });

  it("replaces a fallback title on the first refresh, before any model title", () => {
    expect(
      shouldRetitle({
        state: { titleSource: "machine", titleText: "@Reintersect can you check the deploy?" },
        messageCount: 1,
        baseline: Option.none(),
        nowMs: BASE_MS,
      }),
    ).toBe(true);
  });

  it("titles an emptied title straight away even after a model title", () => {
    expect(
      shouldRetitle({
        state: { ...machineTitled, titleText: "" },
        messageCount: 5,
        baseline: Option.some({ messageCount: 4, atMs: BASE_MS }),
        nowMs: BASE_MS,
      }),
    ).toBe(true);
  });
});

describe("title and line validation", () => {
  it("names each title problem for the retry", () => {
    expect(titleProblems({ title: "Pricing page launch" })).toEqual([]);
    expect(titleProblems({ title: "Pricing Page Launch Plan." })).toEqual([
      "It ends with a period (title, at most 60 characters)",
      "It is in title case; use sentence case (title, at most 60 characters)",
    ]);
    expect(titleProblems({ title: "x".repeat(61) })).toEqual([
      "It is too long (title, at most 60 characters)",
    ]);
  });

  it("checks the line length and dashes", () => {
    expect(lineProblems("")({ line: "Maya is waiting on Kai for the copy" })).toEqual([]);
    expect(lineProblems("")({ line: `Maya — ${"waiting ".repeat(12)}` })).toEqual([
      "It is too long (line, at most 90 characters)",
      "It contains a dash (line, at most 90 characters)",
    ]);
  });

  it("flags a line that restates the title", () => {
    const title = "CI billing outage delays launch";

    expect(
      lineProblems(title)({
        line: "CI billing outage puts launch at risk; Austin's reply is pending",
      }),
    ).toEqual([LINE_RESTATES_TITLE]);
    expect(lineProblems(title)({ line: "Waiting on Austin to confirm the new card" })).toEqual([]);
  });

  it("calls a line short under five words or 24 characters", () => {
    expect(isShortLine("Waiting on Austin")).toBe(true);
    expect(isShortLine("Kai owns the fix")).toBe(true);
    expect(isShortLine("Kai ships it to all of us")).toBe(false);
    expect(isShortLine("Waiting on Austinsmithers")).toBe(true);
    expect(isShortLine("The export ships as CSV and PDF")).toBe(false);
  });
});

const proposal = chatMessage({
  id: "m-1",
  authorId: "maya",
  text: "let's ship the pricing page on friday",
  createdAt: minutesAfter(0),
});
const yes = chatMessage({
  id: "m-2",
  authorId: "kai",
  text: "agreed, friday works",
  replyToId: "m-1",
  createdAt: minutesAfter(1),
});

describe("settled validation", () => {
  const check = settledProblems([proposal, yes]);
  const shipFriday: SettledProposal = {
    proposalId: "m-1",
    kind: "plan",
    commits: true,
    acceptanceIds: ["m-2"],
    objectionIds: [],
    statement: "Ship on Friday",
  };

  it("names each settled problem for the retry", () => {
    expect(check({ proposals: [shipFriday] })).toEqual([]);
    expect(check({ proposals: [] })).toEqual([]);
    expect(check({ proposals: [{ ...shipFriday, acceptanceIds: ["m-9"] }] })).toEqual([
      "A proposalId, acceptanceIds or objectionIds entry isn't a message id from the transcript",
    ]);
    expect(check({ proposals: [shipFriday, { ...shipFriday, kind: "opinion" }] })).toEqual([
      "A message is listed as a proposal more than once; list each proposal once",
    ]);
    expect(
      check({ proposals: [{ ...shipFriday, proposalId: "m-2", acceptanceIds: ["m-1"] }] }),
    ).toEqual(["acceptanceIds and objectionIds list only messages that come after their proposal"]);
    expect(check({ proposals: [{ ...shipFriday, statement: " " }] })).toEqual([
      "Every proposal needs a statement",
    ]);
    expect(
      check({
        proposals: Array.map(["m-1", "m-1", "m-1", "m-1"], (proposalId, index) => ({
          ...shipFriday,
          proposalId,
          statement: `Option ${index}`,
        })),
      }),
    ).toEqual([
      "List at most 3 proposals: the ones that matter for where the conversation stands, always including the newest one anyone responded to",
      "A message is listed as a proposal more than once; list each proposal once",
    ]);
  });

  it("leaves a proposal only its proposer backs, or one nobody commits to, to the code gate", () => {
    expect(check({ proposals: [{ ...shipFriday, acceptanceIds: [] }] })).toEqual([]);
    expect(check({ proposals: [{ ...shipFriday, kind: "principle", commits: false }] })).toEqual(
      [],
    );
  });
});

const ask = chatMessage({
  id: "q-1",
  authorId: "maya",
  text: "@Kai can you send the copy?",
  mentions: ["kai"],
});

describe("status validation", () => {
  it("checks status output against the evidence", () => {
    expect(
      statusProblems({ statusSet: DEFAULT_STATUS_SET, messages: [ask] })({
        statusId: "waiting",
        waitingOn: ["kai"],
        waitingOnRoom: false,
        evidenceMessageIds: ["q-1"],
        confidence: 0.9,
      }),
    ).toEqual([]);
    expect(
      statusProblems({ statusSet: DEFAULT_STATUS_SET, messages: [ask] })({
        statusId: "decided",
        waitingOn: [],
        waitingOnRoom: false,
        evidenceMessageIds: [],
        confidence: 0.9,
      }),
    ).toEqual([
      "Decided and quiet statuses can't be chosen: a Decision sets decided and time sets quiet",
    ]);
    expect(
      statusProblems({ statusSet: DEFAULT_STATUS_SET, messages: [ask] })({
        statusId: "done",
        waitingOn: [],
        waitingOnRoom: false,
        evidenceMessageIds: ["q-1"],
        confidence: 0.9,
      }),
    ).toEqual([
      "done needs an evidence message from the person who did the work, or Reintersect's own answer, saying it's finished (fixed, shipped, merged, live, sorted), or else the question and someone else's answer to it",
    ]);
  });

  it("checks a room wait against an open question to the room", () => {
    const roomAsk = chatMessage({
      id: "q-2",
      authorId: "maya",
      text: "anyone know how to fix this?",
    });
    const roomWait = (evidenceMessageIds: ReadonlyArray<string>) =>
      statusProblems({ statusSet: DEFAULT_STATUS_SET, messages: [ask, roomAsk] })({
        statusId: "waiting",
        waitingOn: [],
        waitingOnRoom: true,
        evidenceMessageIds,
        confidence: 0.9,
      });

    expect(roomWait(["q-2"])).toEqual([]);
    expect(roomWait(["q-1"])).toEqual([
      "waitingOnRoom needs an evidence message that asks the room something nobody else has answered, replied to or reacted to yet",
    ]);
  });
});

describe("the status model gate", () => {
  const plan = chatMessage({ id: "m1", text: "let's ship the export on friday" });
  const agreeing = chatMessage({
    id: "m2",
    authorId: "kai",
    text: "agreed, friday works",
    replyToId: "m1",
    createdAt: minutesAfter(1),
  });
  const asking = chatMessage({
    id: "m3",
    authorId: "kai",
    text: "can you also add the PDF option?",
    replyToId: "m1",
    createdAt: minutesAfter(2),
  });

  it("skips the model when no unheard message asks anyone anything", () => {
    expect(
      needsStatusModel({ acted: actOver([plan, agreeing]), heardThroughMs: Option.none() }),
    ).toBe(false);
  });

  it("asks the model about a question or request it hasn't heard yet", () => {
    const acted = actOver([plan, agreeing, asking]);

    expect(needsStatusModel({ acted, heardThroughMs: Option.none() })).toBe(true);
    expect(
      needsStatusModel({ acted, heardThroughMs: Option.some(Date.parse(minutesAfter(2))) }),
    ).toBe(false);
  });

  const heardFirst = Option.some(Date.parse(minutesAfter(0)));
  const later = (id: string, authorId: string, text: string, minutes: number) =>
    chatMessage({ id, authorId, text, createdAt: minutesAfter(minutes) });
  const fixed = later("w2", "rafe", "thumbnail fix is live, images are sharp now", 1);

  it("asks the model about an unheard finished or doing statement", () => {
    expect(needsStatusModel({ acted: actOver([plan, fixed]), heardThroughMs: heardFirst })).toBe(
      true,
    );
    expect(
      needsStatusModel({
        acted: actOver([plan, later("w2", "rafe", "safe area inset. fixing", 1)]),
        heardThroughMs: heardFirst,
      }),
    ).toBe(true);
    expect(
      needsStatusModel({
        acted: actOver([plan, later("w2", "ada", "they're blocked on it", 1)]),
        heardThroughMs: heardFirst,
      }),
    ).toBe(false);
  });

  it("asks the model about an acknowledgement of a finished statement or an answer", () => {
    const heardFix = Option.some(Date.parse(minutesAfter(1)));
    const asked = later("q1", "odile", "can you add me to the testflight?", 0);
    const answered = chatMessage({
      id: "q2",
      authorId: "rafe",
      text: "u r on the testflight",
      replyToId: "q1",
      createdAt: minutesAfter(1),
    });

    expect(
      needsStatusModel({
        acted: actOver([plan, fixed, later("w3", "tove", "oh nice", 2)]),
        heardThroughMs: heardFix,
      }),
    ).toBe(true);
    expect(
      needsStatusModel({
        acted: actOver([asked, answered, later("q3", "odile", "ty", 2)]),
        heardThroughMs: heardFix,
      }),
    ).toBe(true);
    expect(
      needsStatusModel({
        acted: actOver([plan, later("w3", "tove", "oh nice", 2)]),
        heardThroughMs: heardFix,
      }),
    ).toBe(false);
  });

  it("asks the model about an unheard acknowledging reaction on a finished statement", () => {
    const acted = actOver([plan, fixed]);
    const heardFix = Option.some(Date.parse(minutesAfter(1)));
    const reaction = (actorId: string, emoji: string) => ({
      messageId: "w2",
      emoji,
      actorId,
      atMs: Date.parse(minutesAfter(2)),
    });

    expect(
      needsStatusModel({ acted, heardThroughMs: heardFix, reactions: [reaction("tove", "🙌")] }),
    ).toBe(true);
    expect(
      needsStatusModel({ acted, heardThroughMs: heardFix, reactions: [reaction("rafe", "🙌")] }),
    ).toBe(false);
    expect(
      needsStatusModel({ acted, heardThroughMs: heardFix, reactions: [reaction("tove", "👀")] }),
    ).toBe(false);
  });

  const asked = later("q1", "odile", "can you add me to the testflight?", 0);
  const replied = actOver([asked, later("q2", "rafe", "u r on the testflight", 1)]);

  it("hears a reply from someone the conversation waits on, apart from the other cues", () => {
    expect(needsStatusModel({ acted: replied, heardThroughMs: heardFirst })).toBe(false);
    expect(
      waitedOnReplies({
        acted: replied,
        heardThroughMs: heardFirst,
        waitingOn: ["rafe"],
        messageCount: 2,
      }),
    ).toEqual(Option.some(["q2"]));
    expect(
      waitedOnReplies({
        acted: replied,
        heardThroughMs: Option.some(Date.parse(minutesAfter(1))),
        waitingOn: ["rafe"],
        messageCount: 2,
      }),
    ).toEqual(Option.none());
  });

  it("doesn't hear a reply from someone it isn't waiting on", () => {
    expect(
      waitedOnReplies({
        acted: actOver([asked, later("q2", "tove", "u r on the testflight", 1)]),
        heardThroughMs: heardFirst,
        waitingOn: ["rafe"],
        messageCount: 2,
      }),
    ).toEqual(Option.none());
  });

  it("doesn't hear it when the window misses the conversation's first message", () => {
    expect(
      waitedOnReplies({
        acted: replied,
        heardThroughMs: heardFirst,
        waitingOn: ["rafe"],
        messageCount: 41,
      }),
    ).toEqual(Option.none());
  });

  it("waits for someone to acknowledge Reintersect's own reply before asking the model", () => {
    const reply = chatMessage({
      id: "a1",
      authorId: "reintersect",
      authorKind: "agent",
      text: "Added the PDF option to the export menu",
      createdAt: minutesAfter(1),
    });
    const heardReply = Option.some(Date.parse(minutesAfter(1)));

    expect(needsStatusModel({ acted: actOver([plan, reply]), heardThroughMs: heardFirst })).toBe(
      false,
    );
    expect(
      needsStatusModel({
        acted: actOver([plan, reply, later("a2", "tove", "oh nice", 2)]),
        heardThroughMs: heardReply,
      }),
    ).toBe(true);
  });
});

describe("the line gate", () => {
  const messages = [
    chatMessage({ id: "m1", createdAt: minutesAfter(0) }),
    chatMessage({ id: "m2", createdAt: minutesAfter(3) }),
  ] as const;

  it("writes a line the first time and after anything new", () => {
    expect(isLineDue({ lastLine: Option.none(), messages, phaseChangedAtMs: 0 })).toBe(true);
    expect(
      isLineDue({
        lastLine: Option.some({ heardThroughMs: Date.parse(minutesAfter(1)), atMs: BASE_MS }),
        messages,
        phaseChangedAtMs: 0,
      }),
    ).toBe(true);
  });

  it("skips the line when nothing it read has changed", () => {
    const lastLine = Option.some({
      heardThroughMs: Date.parse(minutesAfter(3)),
      atMs: Date.parse(minutesAfter(4)),
    });

    expect(isLineDue({ lastLine, messages, phaseChangedAtMs: Date.parse(minutesAfter(2)) })).toBe(
      false,
    );
    expect(isLineDue({ lastLine, messages, phaseChangedAtMs: Date.parse(minutesAfter(5)) })).toBe(
      true,
    );
  });
});
