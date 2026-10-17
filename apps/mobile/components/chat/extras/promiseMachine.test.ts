/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import type { PromiseMachineSource } from "@/components/chat/model/promises";
import {
  canReopenPromise,
  closedChangeOf,
  isClosedByReintersect,
  movedChangeOf,
  promiseMachineChange,
} from "./promiseMachine";

jest.mock("@reintersect/effect/schema", () =>
  jest.requireActual("../../../../../packages/database/src/circleAgent"),
);

const VIEWER = "member-theo";
const PARTNER = "member-kai";
const NOW = new Date(2026, 9, 9, 12, 0).getTime();
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

const row = (overrides: Partial<PromiseMachineSource>): PromiseMachineSource => ({
  dueAt: NOW + DAY,
  ownerMemberId: PARTNER,
  dmMessageId: "dm-1",
  chatMessageId: null,
  status: "open",
  statusChangedAt: null,
  statusChangedById: null,
  closedEvidenceMessageId: null,
  closedEvidenceSource: null,
  closedKind: null,
  movedFromDueAt: null,
  movedAt: null,
  counterparts: [{ memberId: VIEWER }],
  ...overrides,
});

const closed = (overrides: Partial<PromiseMachineSource>) =>
  row({
    status: "done",
    statusChangedAt: NOW - HOUR,
    statusChangedById: "reintersect",
    ...overrides,
  });

describe("isClosedByReintersect", () => {
  it("is true only for a done or removed promise Reintersect closed", () => {
    expect(isClosedByReintersect(closed({}))).toBe(true);
    expect(isClosedByReintersect(closed({ status: "dropped" }))).toBe(true);
    expect(isClosedByReintersect(closed({ statusChangedById: PARTNER }))).toBe(false);
    expect(isClosedByReintersect(closed({ status: "withdrawn" }))).toBe(false);
    expect(isClosedByReintersect(row({}))).toBe(false);
  });
});

describe("promiseMachineChange", () => {
  it("has nothing to say about a promise nobody touched", () => {
    expect(promiseMachineChange(row({}), VIEWER)).toBeNull();
  });

  it("reads a promise Reintersect marked done, with the direct message it cited", () => {
    const change = promiseMachineChange(
      closed({ closedEvidenceSource: "dm", closedEvidenceMessageId: "dm-9" }),
      VIEWER,
    );

    expect(change).toStrictEqual({
      kind: "done",
      at: NOW - HOUR,
      cited: { source: "dm", messageId: "dm-9", personId: PARTNER },
    });
  });

  it("finds the other person from the owner's side too", () => {
    const change = promiseMachineChange(
      closed({
        ownerMemberId: VIEWER,
        counterparts: [{ memberId: PARTNER }],
        closedEvidenceSource: "dm",
        closedEvidenceMessageId: "dm-9",
      }),
      VIEWER,
    );

    expect(change?.cited).toStrictEqual({ source: "dm", messageId: "dm-9", personId: PARTNER });
  });

  it("cites a circle message by its id alone", () => {
    const change = promiseMachineChange(
      closed({ closedEvidenceSource: "circleChat", closedEvidenceMessageId: "comment-4" }),
      VIEWER,
    );

    expect(change?.cited).toStrictEqual({ source: "circleChat", messageId: "comment-4" });
  });

  it("has no line to show for a call transcript turn or when nothing was cited", () => {
    const fromCall = promiseMachineChange(
      closed({
        status: "dropped",
        closedKind: "noise",
        closedEvidenceSource: "call",
        closedEvidenceMessageId: "call-1:14",
      }),
      VIEWER,
    );

    expect(fromCall).toStrictEqual({
      kind: "removed",
      at: NOW - HOUR,
      cited: null,
      reason: "noise",
    });
    expect(promiseMachineChange(closed({}), VIEWER)?.cited).toBeNull();
  });

  it("carries why a promise was removed, when Reintersect said", () => {
    expect(
      promiseMachineChange(closed({ status: "dropped", closedKind: "conditional" }), VIEWER),
    ).toMatchObject({ kind: "removed", reason: "conditional" });
    expect(promiseMachineChange(closed({ status: "dropped" }), VIEWER)).toMatchObject({
      kind: "removed",
      reason: null,
    });
  });

  it("says nothing for a promise a person closed", () => {
    expect(promiseMachineChange(closed({ statusChangedById: PARTNER }), VIEWER)).toBeNull();
  });

  it("reads a re-dated promise with the date it had and its own line", () => {
    const change = promiseMachineChange(
      row({ dueAt: NOW + 3 * DAY, movedFromDueAt: NOW + DAY, movedAt: NOW - HOUR }),
      VIEWER,
    );

    expect(change).toStrictEqual({
      kind: "moved",
      at: NOW - HOUR,
      cited: { source: "dm", messageId: "dm-1", personId: PARTNER },
      fromDueAt: NOW + DAY,
    });
  });

  it("reads a promise that gained a date as moved from no date", () => {
    expect(
      promiseMachineChange(row({ movedFromDueAt: null, movedAt: NOW - HOUR }), VIEWER),
    ).toMatchObject({ kind: "moved", fromDueAt: null });
  });

  it("points a re-dated circle promise at its circle message", () => {
    const change = promiseMachineChange(
      row({
        dmMessageId: null,
        chatMessageId: "comment-2",
        movedFromDueAt: NOW + 2 * DAY,
        movedAt: NOW - HOUR,
      }),
      VIEWER,
    );

    expect(change?.cited).toStrictEqual({ source: "circleChat", messageId: "comment-2" });
  });

  it("does not call a reworded promise moved when its date is the same", () => {
    expect(
      promiseMachineChange(row({ movedFromDueAt: NOW + DAY, movedAt: NOW - HOUR }), VIEWER),
    ).toBeNull();
  });

  it("shows the close, not an earlier move, once Reintersect closes a re-dated promise", () => {
    const change = promiseMachineChange(
      closed({ movedFromDueAt: NOW - DAY, movedAt: NOW - 2 * HOUR }),
      VIEWER,
    );

    expect(change?.kind).toBe("done");
  });
});

describe("canReopenPromise", () => {
  it("lets the owner and anyone it was made to reopen it, and nobody else", () => {
    const promise = row({ ownerMemberId: PARTNER, counterparts: [{ memberId: VIEWER }] });

    expect(canReopenPromise(promise, PARTNER)).toBe(true);
    expect(canReopenPromise(promise, VIEWER)).toBe(true);
    expect(canReopenPromise(promise, "member-ada")).toBe(false);
  });
});

describe("closedChangeOf and movedChangeOf", () => {
  const done = promiseMachineChange(closed({}), VIEWER);
  const moved = promiseMachineChange(
    row({ movedFromDueAt: NOW + 2 * DAY, movedAt: NOW - HOUR }),
    VIEWER,
  );

  it("tell a close from a move", () => {
    expect(closedChangeOf(done)?.kind).toBe("done");
    expect(movedChangeOf(done)).toBeNull();
    expect(closedChangeOf(moved)).toBeNull();
    expect(movedChangeOf(moved)?.kind).toBe("moved");
    expect(closedChangeOf(null)).toBeNull();
    expect(movedChangeOf(null)).toBeNull();
  });
});
