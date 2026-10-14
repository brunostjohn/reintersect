import type { CardState } from "#circleChat/cards/types";
import { describe, expect, it } from "@effect/vitest";
import { actOver, DEFAULT_STATUS_SET } from "@reintersect/chat-structuring/status";
import { Option } from "effect";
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
  it("rejects an agreement backed only by the proposer or below the confidence bar", () => {
    const check = settledProblems({
      messages: [proposal, yes],
      ask: {
        trigger: "candidate",
        candidate: {
          proposalId: "m-1",
          proposerId: "maya",
          implied: false,
          supporters: ["kai"],
          evidenceMessageIds: ["m-1", "m-2"],
          reactionSupporters: [],
          disputed: false,
        },
      },
    });
    const agreed = {
      agreed: true,
      statement: "Ship on Friday",
      evidenceMessageIds: ["m-1", "m-2"],
      confidence: 0.9,
    };

    expect(check(agreed)).toEqual([]);
    expect(check({ ...agreed, evidenceMessageIds: ["m-1"] })).toEqual([
      "The evidence only shows the person who proposed it",
    ]);
    expect(check({ ...agreed, confidence: 0.79 })).toEqual([
      "The confidence is too low to call it agreed",
    ]);
    expect(check({ ...agreed, agreed: false, confidence: 0.1 })).toEqual([]);
  });

  it("takes the proposer of a signal ask from the earliest message the answer cites", () => {
    const check = settledProblems({
      messages: [proposal, yes],
      ask: {
        trigger: "signal",
        signals: [
          { kind: "agreement", messageId: "m-2", targetId: "m-1", actorId: "kai", atMs: 0 },
        ],
      },
    });
    const agreed = {
      agreed: true,
      statement: "Ship on Friday",
      evidenceMessageIds: ["m-2", "m-1"],
      confidence: 0.9,
    };

    expect(check(agreed)).toEqual([]);
    expect(check({ ...agreed, evidenceMessageIds: ["m-2"] })).toEqual([
      "The evidence only shows the person who proposed it",
    ]);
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
        statusId: "done",
        waitingOn: [],
        waitingOnRoom: false,
        evidenceMessageIds: [],
        confidence: 0.9,
      }),
    ).toEqual(["Only discussing, waiting or agreed statuses can be chosen"]);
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
