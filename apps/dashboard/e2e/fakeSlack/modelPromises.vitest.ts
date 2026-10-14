import type { ChatMessage } from "@reintersect/chat-structuring/contract";
import {
  PromiseAnswerSchema,
  PromiseCheckAnswerSchema,
  promiseCheckProblems,
  promiseCheckPrompt,
  promiseProblems,
  promisePrompt,
} from "@reintersect/background-jobs/modelContracts";
import { describe, expect, it } from "vitest";
import { answerFrom, chatMessage, refusalFrom } from "./modelTestKit";

const PEOPLE = { mem_kai: "Kai", mem_ana: "Ana" };

const TIME_ZONES = { mem_kai: "Europe/Dublin", mem_ana: "UTC" };

const ASK = chatMessage({
  id: "m1",
  authorId: "mem_ana",
  text: "can you send the contract?",
  createdAt: "2026-10-12T09:00:00.000Z",
});

const PROMISE = chatMessage({
  id: "m2",
  authorId: "mem_kai",
  text: "I'll send the contract by Friday",
  createdAt: "2026-10-12T09:01:00.000Z",
});

const STORED = {
  alias: "P1",
  ownerId: "mem_kai",
  counterpartIds: ["mem_ana"],
  text: "Send the contract to Ana",
  dueAt: "2026-10-16T16:00:00.000Z",
  saidAt: PROMISE.createdAt,
};

const later = (authorId: string, text: string) =>
  chatMessage({ id: "m3", authorId, text, createdAt: "2026-10-13T09:00:00.000Z" });

interface TargetOptions {
  readonly message: ChatMessage;
  readonly canChange?: ReadonlyArray<string>;
  readonly canRelease?: ReadonlyArray<string>;
}

const extract = ({ message, canChange = [], canRelease = [] }: TargetOptions) => {
  const open = canChange.length + canRelease.length > 0;
  const input = {
    source: "dm" as const,
    at: "2026-10-13T09:05:00.000Z",
    people: PEOPLE,
    timeZones: TIME_ZONES,
    targets: [{ message, context: [ASK], canChange, canRelease }],
    openPromises: open ? [STORED] : [],
  };
  const answer = answerFrom({
    model: "reintersect-e2e/promise",
    prompt: promisePrompt(input),
    schema: PromiseAnswerSchema,
  });

  return { answer, problems: promiseProblems(input)(answer) };
};

const check = (since: ReadonlyArray<ChatMessage>) => {
  const input = {
    source: "dm" as const,
    at: "2026-10-16T14:00:00.000Z",
    people: PEOPLE,
    timeZones: TIME_ZONES,
    promise: { ...STORED, messageId: PROMISE.id, changed: false },
    messages: [ASK, PROMISE, ...since],
    omitted: 0,
  };
  const answer = answerFrom({
    model: "reintersect-e2e/promise_check",
    prompt: promiseCheckPrompt(input),
    schema: PromiseCheckAnswerSchema,
  });

  return { answer, problems: promiseCheckProblems(input)(answer) };
};

describe("the fake promise answers", () => {
  it("turns a commitment into a promise due on the day it names", () => {
    expect(extract({ message: PROMISE })).toEqual({
      answer: {
        promises: [
          {
            key: "N1",
            messageId: "m2",
            ownerId: "mem_kai",
            counterpartIds: ["mem_ana"],
            text: "Send the contract by Friday",
            due: { date: "2026-10-16", time: null },
            confidence: 0.95,
            replaces: null,
          },
        ],
        withdrawals: [],
      },
      problems: [],
    });
  });

  it("reads a time of day and finds nothing where nobody commits", () => {
    const timed = extract({ message: later("mem_kai", "I'll call the bank tomorrow at 3pm") });

    expect(timed.answer.promises[0]).toMatchObject({
      text: "Call the bank tomorrow at 3pm",
      due: { date: "2026-10-14", time: "15:00" },
    });
    expect(timed.problems).toEqual([]);
    expect(extract({ message: later("mem_kai", "thanks, that works") }).answer).toEqual({
      promises: [],
      withdrawals: [],
    });
  });

  it("re-dates, takes back and releases an open promise the message may change", () => {
    const moved = extract({
      message: later("mem_kai", "actually I can't do Friday, Monday instead"),
      canChange: ["P1"],
    });
    const takenBack = extract({
      message: later("mem_kai", "scratch that, I can't after all"),
      canChange: ["P1"],
    });
    const released = extract({
      message: later("mem_ana", "no need any more, found it"),
      canRelease: ["P1"],
    });

    expect(moved.answer.promises[0]).toMatchObject({
      text: "Send the contract to Ana",
      due: { date: "2026-10-19", time: null },
      replaces: "P1",
    });
    expect(takenBack.answer.withdrawals).toEqual([
      { messageId: "m3", promise: "P1", confidence: 0.95 },
    ]);
    expect(released.answer.withdrawals).toEqual([
      { messageId: "m3", promise: "P1", confidence: 0.95 },
    ]);
    expect([moved.problems, takenBack.problems, released.problems]).toEqual([[], [], []]);
  });

  it("lets a promise stand until a later line from the right person changes it", () => {
    const stands = check([]);
    const done = check([later("mem_kai", "sent it over just now")]);
    const received = check([later("mem_ana", "got it, thanks")]);
    const released = check([later("mem_ana", "no need any more, found it")]);
    const moved = check([later("mem_kai", "actually I can't do Friday, Monday instead")]);

    expect(stands.answer).toEqual({
      verdict: "stands",
      evidenceMessageId: null,
      text: null,
      due: null,
      kind: null,
      confidence: 0.95,
    });
    expect(done.answer).toMatchObject({ verdict: "done", evidenceMessageId: "m3" });
    expect(received.answer).toMatchObject({ verdict: "done", evidenceMessageId: "m3" });
    expect(released.answer).toMatchObject({ verdict: "closed", evidenceMessageId: "m3" });
    expect(moved.answer).toMatchObject({
      verdict: "moved",
      evidenceMessageId: "m3",
      text: "Send the contract to Ana",
      due: { date: "2026-10-19", time: null },
    });
    expect([stands, done, received, released, moved].flatMap(({ problems }) => problems)).toEqual(
      [],
    );
  });

  it("refuses a promise prompt with no target blocks", () => {
    expect(
      refusalFrom({
        model: "reintersect-e2e/promise",
        prompt: "Find the promises.",
        schema: PromiseAnswerSchema,
      }),
    ).toEqual({
      status: 400,
      message:
        'The e2e model recognised promise but could not read its prompt: no "Target n" blocks with a message line',
    });
  });
});
