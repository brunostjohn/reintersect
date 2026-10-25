import type { StatusChange } from "@reintersect/chat-structuring/status";
import type { ExternalWaitState, OpenExternalWait } from "#circleChat/cards/externalWaits";
import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import { externalWaitWhy, holdForExternalWaits } from "#circleChat/cards/externalWaits";

const NOW_MS = Date.parse("2026-10-22T10:00:00.000Z");

const WAIT: OpenExternalWait = {
  id: "wait_1",
  personId: "person_sam",
  name: "Sam Lee",
  why: "Send the security questionnaire",
  sinceMs: Date.parse("2026-10-22T09:00:00.000Z"),
};

const state = (overrides: Partial<ExternalWaitState> = {}): ExternalWaitState => ({
  phase: "discussing",
  phaseSource: "machine",
  waitingOn: [],
  waitingOnRoom: false,
  ...overrides,
});

const EXTERNAL_WAITING = state({ phase: "waiting" });

const toDiscussing: StatusChange = {
  from: "waiting",
  to: "discussing",
  waitingOn: [],
  setBy: "machine",
  cause: {
    _tag: "Inference",
    atMs: NOW_MS,
    evidenceAtMs: NOW_MS,
    source: "chat",
    phase: "discussing",
    waitingOn: [],
    waitingOnRoom: false,
    evidenceMessageIds: [],
    confidence: 0.8,
  },
};

const hold = (options: Partial<Parameters<typeof holdForExternalWaits>[0]>) =>
  holdForExternalWaits({
    change: Option.none(),
    state: state(),
    waits: [WAIT],
    agreed: false,
    nowMs: NOW_MS,
    ...options,
  });

describe("holdForExternalWaits", () => {
  it("puts a discussing card on waiting while someone outside owes it something", () => {
    const held = hold({});

    expect(held.external).toBe(true);
    expect(
      Option.map(held.change, ({ from, to, waitingOn }) => ({ from, to, waitingOn })),
    ).toStrictEqual(Option.some({ from: "discussing", to: "waiting", waitingOn: [] }));
    expect(
      Option.map(held.change, ({ cause }) =>
        cause._tag === "Inference" ? cause.evidenceAtMs : null,
      ),
    ).toStrictEqual(Option.some(WAIT.sinceMs));
  });

  it("keeps an outside wait when a pass would move the card back to discussing", () => {
    expect(hold({ state: EXTERNAL_WAITING, change: Option.some(toDiscussing) })).toStrictEqual({
      change: Option.none(),
      external: false,
    });
  });

  it("leaves a member wait, a room wait and a decided card alone", () => {
    const onMembers: StatusChange = {
      ...toDiscussing,
      from: "discussing",
      to: "waiting",
      waitingOn: ["mem_ada"],
    };

    expect(hold({ change: Option.some(onMembers) }).change).toStrictEqual(Option.some(onMembers));
    expect(hold({ state: state({ phase: "waiting", waitingOnRoom: true }) }).change).toStrictEqual(
      Option.none(),
    );
    expect(hold({ state: state({ phase: "decided" }) }).change).toStrictEqual(Option.none());
  });

  it("returns the card to agreed or discussing once the last outside wait is resolved", () => {
    const back = (agreed: boolean) =>
      Option.map(hold({ state: EXTERNAL_WAITING, waits: [], agreed }).change, ({ from, to }) => ({
        from,
        to,
      }));

    expect(back(true)).toStrictEqual(Option.some({ from: "waiting", to: "agreed" }));
    expect(back(false)).toStrictEqual(Option.some({ from: "waiting", to: "discussing" }));
  });

  it("never moves a waiting card a person set, or one that waits on members", () => {
    expect(
      hold({ state: state({ phase: "waiting", phaseSource: "person" }), waits: [] }).change,
    ).toStrictEqual(Option.none());
    expect(
      hold({ state: state({ phase: "waiting", waitingOn: ["mem_ada"] }), waits: [] }).change,
    ).toStrictEqual(Option.none());
  });
});

describe("externalWaitWhy", () => {
  it("names the outside person and what the team is waiting on", () => {
    expect(externalWaitWhy([WAIT])).toStrictEqual(
      Option.some("Sam Lee: Send the security questionnaire"),
    );
    expect(externalWaitWhy([])).toStrictEqual(Option.none());
  });
});
