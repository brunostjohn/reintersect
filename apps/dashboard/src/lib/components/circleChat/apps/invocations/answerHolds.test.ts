import type { AppInvocationRow } from "./types";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ANSWER_HOLD_MS, AnswerHolds } from "./answerHolds";

const row = (fields: Partial<AppInvocationRow>): AppInvocationRow => ({
  id: "invocation-1",
  kind: "Command",
  name: "deploy",
  installId: "install-1",
  status: "Running",
  createdAt: 0,
  ...fields,
});

const heldIds = (holds: AnswerHolds, live: ReadonlyArray<AppInvocationRow> = []) =>
  holds.missingFrom(live).map(({ id }) => id);

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("AnswerHolds", () => {
  it("keeps a thinking row from the moment it leaves the query until the hold lapses", () => {
    const holds = new AnswerHolds();

    holds.settle([row({ status: "Deferred" })]);

    expect(heldIds(holds)).toEqual(["invocation-1"]);

    holds.settle([]);

    expect(heldIds(holds)).toEqual(["invocation-1"]);

    vi.advanceTimersByTime(ANSWER_HOLD_MS);

    expect(heldIds(holds)).toEqual([]);
  });

  it("never doubles a row the query still returns", () => {
    const holds = new AnswerHolds();
    const thinking = row({});

    holds.settle([thinking]);

    expect(heldIds(holds, [thinking])).toEqual([]);
  });

  it("releases the hold when the same run comes back failed, private or with a notice", () => {
    const holds = new AnswerHolds();

    holds.settle([row({})]);
    holds.settle([]);
    holds.settle([row({ status: "Failed" })]);

    expect(heldIds(holds)).toEqual([]);
  });

  it("never holds rows that were not thinking, so a dismissal disappears at once", () => {
    const holds = new AnswerHolds();

    holds.settle([row({ status: "Failed" }), row({ id: "private", status: "Answered" })]);
    holds.settle([]);

    expect(heldIds(holds)).toEqual([]);
  });

  it("drops every hold and timer when cleared", () => {
    const holds = new AnswerHolds();

    holds.settle([row({})]);
    holds.settle([]);
    holds.clear();

    expect(heldIds(holds)).toEqual([]);
    expect(vi.getTimerCount()).toBe(0);
  });
});
