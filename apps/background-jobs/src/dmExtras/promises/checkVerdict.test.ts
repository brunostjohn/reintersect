import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import { PROMISE_CHECK_CUTOFFS } from "#dmExtras/constants";
import {
  BYSTANDER,
  checkAnswer,
  checkInput,
  circleCheckInput,
  movedAnswer,
  SENT,
  THANKS,
} from "./checkTestFixtures.ts";
import { promiseCheckEffect, promiseCheckProblems, settlePromiseCheck } from "./checkVerdict.ts";
import { ANA, ASK, CHANGE, KAI, PROMISE, RELEASE } from "./testFixtures.ts";

const MONDAY = new Date("2026-10-19T16:00:00.000Z");

const DM = checkInput();

const problems = promiseCheckProblems(DM);

const settle = (answer: ReturnType<typeof checkAnswer>, input = DM) =>
  settlePromiseCheck({ input, answer, cutoffs: PROMISE_CHECK_CUTOFFS });

const done = (evidenceMessageId: string, confidence = 0.95) =>
  checkAnswer({ verdict: "done", evidenceMessageId, confidence });

const closed = (evidenceMessageId: string, confidence = 0.95) =>
  checkAnswer({ verdict: "closed", evidenceMessageId, confidence });

const neverPromise = (confidence = 0.95) =>
  checkAnswer({ verdict: "not_a_promise", kind: "joke", confidence });

describe("promiseCheckProblems", () => {
  it("accepts each verdict when its cited line is by someone allowed", () => {
    expect(problems(checkAnswer())).toStrictEqual([]);
    expect(problems(movedAnswer())).toStrictEqual([]);
    expect(problems(movedAnswer({ due: null }))).toStrictEqual([]);
    expect(problems(closed(CHANGE.id))).toStrictEqual([]);
    expect(problems(closed(RELEASE.id))).toStrictEqual([]);
    expect(problems(done(SENT.id))).toStrictEqual([]);
    expect(problems(done(THANKS.id))).toStrictEqual([]);
    expect(problems(neverPromise())).toStrictEqual([]);
    expect(
      problems(
        checkAnswer({ verdict: "not_a_promise", kind: "conditional", evidenceMessageId: ASK.id }),
      ),
    ).toStrictEqual([]);
  });

  it("refuses a move cited to a line its owner didn't write", () => {
    expect(problems(movedAnswer({ evidenceMessageId: RELEASE.id }))).toStrictEqual([
      "Only the owner can move the promise: evidenceMessageId m4 must be a message by the owner",
    ]);
  });

  it("refuses a close or a done cited to a bystander's line", () => {
    const inCircle = promiseCheckProblems(circleCheckInput({ counterpartIds: [ANA] }));

    expect(inCircle(closed(BYSTANDER.id))).toStrictEqual([
      "evidenceMessageId m7 for closed must be a message by the owner or by a person the promise was made to",
    ]);
    expect(inCircle(done(BYSTANDER.id))).toStrictEqual([
      "evidenceMessageId m7 for done must be a message by the owner or by a person the promise was made to",
    ]);
    expect(inCircle(done(THANKS.id))).toStrictEqual([]);
  });

  it("refuses a line said before the promise, the promise's own line, and an unknown line", () => {
    expect(problems(done(ASK.id))).toStrictEqual([
      "evidenceMessageId m1 must be a message said after the promise's own line",
    ]);
    expect(problems(done(PROMISE.id))).toStrictEqual([
      "evidenceMessageId m2 must be a message said after the promise's own line",
    ]);
    expect(problems(done("m99"))).toStrictEqual([
      "evidenceMessageId m99 isn't one of the messages",
    ]);
  });

  it("refuses a new due that is not after the cited line", () => {
    expect(problems(movedAnswer({ due: { date: "2026-10-11", time: null } }))).toStrictEqual([
      "due must be after the cited message and within a year of it",
    ]);
  });

  it("refuses never a promise once its owner has changed it", () => {
    const changed = promiseCheckProblems(checkInput({ promise: { changed: true } }));

    expect(changed(neverPromise())).toStrictEqual([
      "Its owner already re-dated or reworded this promise, so it is a real one: not_a_promise isn't allowed",
    ]);
    expect(changed(done(SENT.id))).toStrictEqual([]);
  });

  it("names the shape when a field doesn't fit its verdict", () => {
    const broken = [
      movedAnswer({ text: null }),
      checkAnswer({ verdict: "done" }),
      checkAnswer({ kind: "noise" }),
      checkAnswer({ verdict: "not_a_promise" }),
      closed(RELEASE.id, 1.2),
      movedAnswer({ due: { date: "Monday", time: null } }),
    ];

    for (const answer of broken) {
      expect(problems(answer)).toHaveLength(1);
      expect(problems(answer)[0]).toContain("The answer breaks the shape");
    }
  });
});

describe("settlePromiseCheck", () => {
  it("lets the promise stand when the answer says so", () => {
    expect(settle(checkAnswer())).toEqual({ _tag: "Stands", ignored: Option.none() });
  });

  it("re-dates on the owner's line, and drops the date when the answer has none", () => {
    expect(settle(movedAnswer())).toEqual({
      _tag: "Moved",
      messageId: CHANGE.id,
      authorId: KAI,
      text: "Send the contract to Ana",
      dueAt: Option.some(MONDAY),
      confidence: 0.95,
    });
    expect(settle(movedAnswer({ due: null }))).toMatchObject({
      _tag: "Moved",
      dueAt: Option.none(),
    });
  });

  it("says who closed it and who showed it was done", () => {
    expect(settle(closed(CHANGE.id))).toEqual({
      _tag: "Closed",
      by: "owner",
      messageId: CHANGE.id,
      authorId: KAI,
      confidence: 0.95,
    });
    expect(settle(closed(RELEASE.id))).toMatchObject({ _tag: "Closed", by: "counterpart" });
    expect(settle(done(SENT.id))).toEqual({
      _tag: "Done",
      by: "owner",
      messageId: SENT.id,
      authorId: KAI,
      confidence: 0.95,
    });
    expect(settle(done(THANKS.id))).toMatchObject({
      _tag: "Done",
      by: "counterpart",
      authorId: ANA,
    });
  });

  it("drops a line that never was a promise, with its kind", () => {
    expect(settle(neverPromise())).toEqual({
      _tag: "NotPromise",
      kind: "joke",
      messageId: Option.none(),
      confidence: 0.95,
    });
  });

  it("lets the promise stand under each cut-off and says what it ignored", () => {
    const ignored = (verdict: string, confidence: number) => ({
      _tag: "Stands",
      ignored: Option.some({ verdict, confidence }),
    });

    expect(settle(movedAnswer({ confidence: 0.69 }))).toEqual(ignored("moved", 0.69));
    expect(settle(closed(CHANGE.id, 0.84))).toEqual(ignored("closed", 0.84));
    expect(settle(done(SENT.id, 0.84))).toEqual(ignored("done", 0.84));
    expect(settle(neverPromise(0.89))).toEqual(ignored("not_a_promise", 0.89));
    expect(settle(movedAnswer({ confidence: 0.7 }))).toMatchObject({ _tag: "Moved" });
    expect(settle(done(SENT.id, 0.85))).toMatchObject({ _tag: "Done" });
    expect(settle(neverPromise(0.9))).toMatchObject({ _tag: "NotPromise" });
  });

  it("lets the promise stand when an unchecked answer cites a line nobody may act on", () => {
    const stands = { _tag: "Stands", ignored: Option.none() };

    expect(settle(movedAnswer({ evidenceMessageId: RELEASE.id }))).toEqual(stands);
    expect(settle(done(ASK.id))).toEqual(stands);
    expect(settle(closed("m99"))).toEqual(stands);
    expect(settle(movedAnswer({ due: { date: "2026-10-11", time: null } }))).toEqual(stands);
    expect(settle(neverPromise(), checkInput({ promise: { changed: true } }))).toEqual(stands);
  });
});

describe("promiseCheckEffect", () => {
  it("fires the notice only when the promise stands", () => {
    expect(promiseCheckEffect(DM, settle(checkAnswer()))).toBe("notice");
    expect(promiseCheckEffect(DM, settle(movedAnswer()))).toBe("redated");
    expect(promiseCheckEffect(DM, settle(done(SENT.id)))).toBe("done");
    expect(promiseCheckEffect(DM, settle(neverPromise()))).toBe("dropped");
    expect(promiseCheckEffect(DM, settle(closed(CHANGE.id)))).toBe("closed");
    expect(promiseCheckEffect(DM, settle(closed(RELEASE.id)))).toBe("closed");
  });

  it("keeps the notice when one of several people it was made to releases it", () => {
    const toTwo = circleCheckInput();

    expect(promiseCheckEffect(toTwo, settle(closed(RELEASE.id), toTwo))).toBe("notice");
    expect(promiseCheckEffect(toTwo, settle(closed(CHANGE.id), toTwo))).toBe("closed");
  });
});
