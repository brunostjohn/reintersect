import { describe, expect, it } from "@effect/vitest";
import { promiseProblems } from "./problems.ts";
import {
  ANA,
  ASK,
  answer,
  CHANGE,
  CIRCLE_PEOPLE,
  entry,
  KAI,
  LEE,
  line,
  PROMISE,
  promptInput,
  RELEASE,
  redated,
  STORED,
  target,
  withdrawal,
} from "./testFixtures.ts";

const ONE_TARGET = promptInput({ targets: [{ ...target(PROMISE), context: [ASK] }] });

const TWO_TARGETS = promptInput({ targets: [target(PROMISE), target(CHANGE)] });

const WITH_STORED = promptInput({
  targets: [target(CHANGE, { canChange: ["P1"] })],
  openPromises: [STORED],
});

const BYSTANDER = line({ id: "m6", authorId: LEE, text: "no need, forget it", minute: 6 });

const IN_CIRCLE = promptInput({
  source: "circleChat",
  people: CIRCLE_PEOPLE,
  targets: [target(PROMISE), target(RELEASE), target(BYSTANDER)],
});

const problems = promiseProblems(ONE_TARGET);

describe("promiseProblems for a new promise", () => {
  it("accepts a promise from the author of a target", () => {
    expect(problems(answer([entry()]))).toStrictEqual([]);
  });

  it("rejects a promise read from a context message", () => {
    expect(problems(answer([entry({ messageId: ASK.id, ownerId: ANA })]))).toHaveLength(1);
  });

  it("rejects an owner who didn't write the message", () => {
    expect(problems(answer([entry({ ownerId: ANA, counterpartIds: [KAI] })]))).toHaveLength(1);
  });

  it("rejects counterparts outside the people list or the owner themselves", () => {
    expect(problems(answer([entry({ counterpartIds: ["mem_lee"] })]))).toHaveLength(1);
    expect(problems(answer([entry({ counterpartIds: [KAI] })]))).toHaveLength(1);
  });

  it("rejects a malformed date or a due time before the message", () => {
    expect(problems(answer([entry({ due: { date: "Friday", time: null } })]))).not.toStrictEqual(
      [],
    );
    expect(problems(answer([entry({ due: { date: "2026-10-01", time: "09:00" } })]))).toHaveLength(
      1,
    );
  });

  it("rejects a key that isn't N1, N2 and so on, or that two entries share", () => {
    expect(problems(answer([entry({ key: "first" })]))).toHaveLength(1);
    expect(promiseProblems(TWO_TARGETS)(answer([entry(), redated({ key: "N1" })]))).toHaveLength(1);
  });

  it("accepts an empty answer", () => {
    expect(problems(answer([]))).toStrictEqual([]);
  });
});

describe("promiseProblems for a change", () => {
  it("accepts a later line by the same person re-dating an earlier entry", () => {
    expect(promiseProblems(TWO_TARGETS)(answer([entry(), redated()]))).toStrictEqual([]);
  });

  it("accepts a re-date and a withdrawal of a stored promise the target may change", () => {
    const check = promiseProblems(WITH_STORED);

    expect(check(answer([redated({ key: "N1", replaces: "P1" })]))).toStrictEqual([]);
    expect(check(answer([], [withdrawal({ promise: "P1" })]))).toStrictEqual([]);
  });

  it("rejects an alias the target was not given", () => {
    const check = promiseProblems(WITH_STORED);

    expect(check(answer([redated({ key: "N1", replaces: "P2" })]))).toHaveLength(1);
    expect(check(answer([], [withdrawal({ promise: "P2" })]))).toHaveLength(1);
  });

  it("rejects a re-date of someone else's promise, even by the person it was made to", () => {
    const input = promptInput({ targets: [target(PROMISE), target(RELEASE)] });

    expect(
      promiseProblems(input)(
        answer([entry(), redated({ messageId: RELEASE.id, ownerId: ANA, counterpartIds: [KAI] })]),
      ),
    ).toHaveLength(1);
  });

  it("rejects a change that points at its own line or a later one", () => {
    expect(
      promiseProblems(TWO_TARGETS)(
        answer([entry({ messageId: CHANGE.id }), redated({ replaces: "N1" })]),
      ),
    ).toHaveLength(1);
    expect(
      promiseProblems(TWO_TARGETS)(answer([redated({ key: "N1", replaces: "N2" })])),
    ).toHaveLength(1);
  });

  it("rejects a re-date to before the line that makes it", () => {
    expect(
      promiseProblems(WITH_STORED)(
        answer([redated({ key: "N1", replaces: "P1", due: { date: "2026-10-11", time: null } })]),
      ),
    ).toHaveLength(1);
  });

  it("rejects a withdrawal on a message that isn't a target", () => {
    expect(
      promiseProblems(TWO_TARGETS)(answer([entry()], [withdrawal({ messageId: "m9" })])),
    ).toHaveLength(1);
  });
});

describe("promiseProblems for a release", () => {
  it("accepts the person a promise was made to releasing it", () => {
    const stored = promptInput({
      targets: [target(RELEASE, { canRelease: ["P1"] })],
      openPromises: [STORED],
    });

    expect(
      promiseProblems(IN_CIRCLE)(answer([entry()], [withdrawal({ messageId: RELEASE.id })])),
    ).toStrictEqual([]);
    expect(
      promiseProblems(stored)(answer([], [withdrawal({ messageId: RELEASE.id, promise: "P1" })])),
    ).toStrictEqual([]);
  });

  it("treats the other person in a DM as who it was made to, whatever the entry says", () => {
    const input = promptInput({ targets: [target(PROMISE), target(RELEASE)] });

    expect(
      promiseProblems(input)(
        answer([entry({ counterpartIds: [] })], [withdrawal({ messageId: RELEASE.id })]),
      ),
    ).toStrictEqual([]);
  });

  it("rejects a release by someone the promise was not made to", () => {
    expect(
      promiseProblems(IN_CIRCLE)(answer([entry()], [withdrawal({ messageId: BYSTANDER.id })])),
    ).toHaveLength(1);
  });

  it("rejects a release of a stored promise the line was not given", () => {
    const stored = promptInput({
      targets: [target(RELEASE, { canRelease: ["P1"] })],
      openPromises: [STORED],
    });

    expect(
      promiseProblems(stored)(answer([], [withdrawal({ messageId: RELEASE.id, promise: "P2" })])),
    ).toHaveLength(1);
  });
});
