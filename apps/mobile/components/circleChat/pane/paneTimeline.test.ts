/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import type { StatusHistoryItem } from "@/components/chat/model/cardTypes";
import type { ConversationPhase } from "@/components/chat/model/types";
import { deterministicUlid } from "@reintersect/database/ulid";
import {
  comparePaneEvents,
  DECISION_ECHO_MS,
  decisionTimesAround,
  isDecisionEvent,
  isPaneHeadPresent,
  paneEdgeNeighbour,
  paneEventShownTime,
  paneEventTime,
  paneEventView,
  paneNeighbourShownTime,
  paneNeighbourTime,
  paneRowKey,
  startsPaneDay,
  statusChangesAround,
  statusChangesIn,
  withoutDecisionEchoes,
} from "./paneTimeline";

const AT = new Date(2026, 9, 9, 10, 0).getTime();
const MINUTE = 60_000;

const change = (
  id: string,
  minutes: number,
  phase: ConversationPhase,
  previousPhase: ConversationPhase | null = "discussing",
): StatusHistoryItem => ({
  id,
  previousPhase,
  status: {
    phase,
    engaged: true,
    circleStatusId: null,
    label: null,
    icon: null,
    waitingOn: [],
    waitingOnRoom: false,
    setBy: { kind: "machine", cause: null },
    why: null,
    changedAt: AT + minutes * MINUTE,
  },
});

const HISTORY = [
  change("done", 50, "done", "doing"),
  change("agreed", 20, "agreed"),
  change("opened", 0, "discussing", null),
  change("waiting", 10, "waiting"),
];

const ids = (items: ReadonlyArray<StatusHistoryItem>) => items.map(({ id }) => id);

describe("statusChangesIn", () => {
  it("returns changes inside the window oldest first and skips the opening status", () => {
    expect(ids(statusChangesIn(HISTORY, { after: null, until: null }))).toEqual([
      "waiting",
      "agreed",
      "done",
    ]);
  });

  it("excludes the lower bound and includes the upper one", () => {
    expect(
      ids(statusChangesIn(HISTORY, { after: AT + 10 * MINUTE, until: AT + 50 * MINUTE })),
    ).toEqual(["agreed", "done"]);
  });
});

describe("statusChangesAround", () => {
  it("renders everything up to the first row at the proven start", () => {
    expect(
      ids(
        statusChangesAround(HISTORY, { time: AT + 15 * MINUTE, previous: undefined, next: 0 })
          .before,
      ),
    ).toEqual(["waiting"]);
  });

  it("renders nothing before a row whose neighbour isn't loaded yet", () => {
    const around = statusChangesAround(HISTORY, {
      time: AT + 60 * MINUTE,
      previous: null,
      next: 0,
    });

    expect(around.before).toEqual([]);
    expect(around.after).toEqual([]);
  });

  it("puts changes between two loaded rows before the later one", () => {
    expect(
      ids(
        statusChangesAround(HISTORY, {
          time: AT + 30 * MINUTE,
          previous: AT + 15 * MINUTE,
          next: null,
        }).before,
      ),
    ).toEqual(["agreed"]);
  });

  it("renders changes after the newest row only at the proven end", () => {
    const around = statusChangesAround(HISTORY, {
      time: AT + 30 * MINUTE,
      previous: AT + 25 * MINUTE,
      next: undefined,
    });

    expect(ids(around.after)).toEqual(["done"]);
  });
});

describe("pane events", () => {
  const reply = {
    id: deterministicUlid(AT, "event"),
    kind: "reply",
    replyId: "reply-1",
    sortPath: "b",
    reply: { createdAt: AT + MINUTE },
  };
  const activity = {
    id: deterministicUlid(AT + 2 * MINUTE, "call"),
    kind: "callEnded",
    replyId: null,
    sortPath: "a",
  };

  it("keys replies by their message and everything else by the event", () => {
    expect(paneRowKey(reply)).toBe("reply-1");
    expect(paneRowKey(activity)).toBe(activity.id);
  });

  it("orders events by sort path", () => {
    expect([reply, activity].sort(comparePaneEvents).map(({ kind }) => kind)).toEqual([
      "callEnded",
      "reply",
    ]);
  });

  it("times a reply by its message and other events by their id", () => {
    expect(paneEventTime(reply)).toBe(AT + MINUTE);
    expect(paneEventTime(activity)).toBe(AT + 2 * MINUTE);
    expect(paneEventTime({ ...activity, id: "not-a-ulid" })).toBe(0);
  });

  it("keeps the neighbour tri-state", () => {
    expect(paneNeighbourTime(undefined)).toBeUndefined();
    expect(paneNeighbourTime(null)).toBeNull();
    expect(paneNeighbourTime(reply)).toBe(AT + MINUTE);
  });

  it("tells messages, missing messages, call topics, decisions and activity apart", () => {
    expect(paneEventView(reply)).toBe("message");
    expect(paneEventView({ ...reply, reply: undefined })).toBe("missingMessage");
    expect(paneEventView({ ...activity, kind: "callTopic" })).toBe("callTopic");
    expect(paneEventView({ ...activity, kind: "postResolved", decisionId: "d-1" })).toBe(
      "decision",
    );
    expect(paneEventView({ ...activity, kind: "postDecisionUpdated", decisionId: "d-2" })).toBe(
      "decision",
    );
    expect(paneEventView({ ...activity, kind: "postResolved", decisionId: null })).toBe("activity");
    expect(paneEventView(activity)).toBe("activity");
  });
});

describe("isPaneHeadPresent", () => {
  const keyOf = (row: string) => row;

  it("knows the head from the cached first row before any proof", () => {
    expect(isPaneHeadPresent({ firstKey: "a", rows: ["a", "b"], keyOf })).toBe(true);
  });

  it("is absent while the first row is another row, the head is unknown or nothing is listed", () => {
    expect(isPaneHeadPresent({ firstKey: "a", rows: ["b", "c"], keyOf })).toBe(false);
    expect(isPaneHeadPresent({ firstKey: null, rows: ["a"], keyOf })).toBe(false);
    expect(isPaneHeadPresent({ firstKey: "a", rows: [], keyOf })).toBe(false);
  });
});

describe("paneEdgeNeighbour", () => {
  it("treats a missing neighbour as the edge only once that edge is known", () => {
    expect(paneEdgeNeighbour({ neighbour: "row", known: false })).toBe("row");
    expect(paneEdgeNeighbour({ neighbour: undefined, known: true })).toBeUndefined();
    expect(paneEdgeNeighbour({ neighbour: undefined, known: false })).toBeNull();
  });
});

describe("decision echoes", () => {
  const decisionAt = AT + 30 * MINUTE;
  const resolved = {
    id: deterministicUlid(decisionAt, "resolved"),
    kind: "postResolved",
    replyId: null,
    sortPath: "c",
    decisionId: "decision-1",
  };
  const message = (minutes: number) => ({
    id: deterministicUlid(AT + minutes * MINUTE, `reply-${minutes}`),
    kind: "reply",
    replyId: `reply-${minutes}`,
    sortPath: `r${minutes}`,
    reply: { createdAt: AT + minutes * MINUTE },
  });

  it("recognises resolved and updated decision events that carry a Decision", () => {
    expect(isDecisionEvent(resolved)).toBe(true);
    expect(isDecisionEvent({ ...resolved, kind: "postDecisionUpdated" })).toBe(true);
    expect(isDecisionEvent({ ...resolved, decisionId: null })).toBe(false);
    expect(isDecisionEvent(message(10))).toBe(false);
  });

  it("collects the decision times around a row from itself and both neighbours", () => {
    expect(decisionTimesAround({ event: resolved, previous: message(10), next: null })).toEqual([
      decisionAt,
    ]);
    expect(
      decisionTimesAround({ event: message(40), previous: resolved, next: undefined }),
    ).toEqual([decisionAt]);
    expect(decisionTimesAround({ event: message(40), previous: null, next: message(50) })).toEqual(
      [],
    );
  });

  it("drops the Decided change that lands just before its decision event", () => {
    const before = change("decided-before", 29.5, "decided", "agreed");

    expect(withoutDecisionEchoes([before], [decisionAt])).toEqual([]);
  });

  it("drops the Decided change that lands just after its decision event", () => {
    const after = change("decided-after", 31, "decided", "agreed");

    expect(withoutDecisionEchoes([after], [decisionAt])).toEqual([]);
  });

  it("keeps other changes and a Decided change far from any decision event", () => {
    const doing = change("doing", 30, "doing", "decided");
    const later = change("decided-later", 30 + DECISION_ECHO_MS / MINUTE + 1, "decided", "doing");

    expect(ids(withoutDecisionEchoes([doing, later], [decisionAt]))).toEqual([
      "doing",
      "decided-later",
    ]);
    expect(ids(withoutDecisionEchoes([later], []))).toEqual(["decided-later"]);
  });
});

describe("startsPaneDay", () => {
  it("starts a day at the proven start and on a new local day, never on an unknown neighbour", () => {
    expect(startsPaneDay({ time: AT, previous: undefined })).toBe(true);
    expect(startsPaneDay({ time: AT, previous: null })).toBe(false);
    expect(startsPaneDay({ time: AT, previous: AT - MINUTE })).toBe(false);
    expect(startsPaneDay({ time: AT, previous: AT - 24 * 60 * MINUTE })).toBe(true);
  });
});

describe("a block of messages moved in from a DM", () => {
  const MOVED_AT = AT + 30 * MINUTE;
  const DAY = 86_400_000;
  const said = new Date(2026, 9, 7, 14, 0).getTime();

  const moved = (order: number, saidAt: number) => ({
    id: deterministicUlid(MOVED_AT + order, `moved-${order}`),
    kind: "reply",
    replyId: `reply-${order}`,
    sortPath: `m${order}`,
    reply: { createdAt: MOVED_AT + order, saidAt },
  });

  const first = moved(0, said);
  const second = moved(1, said + MINUTE);
  const nextDay = moved(2, said + DAY);
  const after = {
    id: deterministicUlid(MOVED_AT + 5 * MINUTE, "after"),
    kind: "reply",
    replyId: "reply-after",
    sortPath: "n",
    reply: { createdAt: MOVED_AT + 5 * MINUTE, saidAt: null },
  };

  it("shows each moved reply at the time it was said and keeps its arrival time for ordering", () => {
    expect(paneEventShownTime(first)).toBe(said);
    expect(paneEventTime(first)).toBe(MOVED_AT);
    expect(paneEventShownTime(after)).toBe(MOVED_AT + 5 * MINUTE);
    expect(paneNeighbourShownTime(nextDay)).toBe(said + DAY);
    expect(paneNeighbourShownTime(null)).toBeNull();
    expect(paneNeighbourShownTime(undefined)).toBeUndefined();
  });

  it("starts a day where the original exchange crossed one, and again at the next arrival", () => {
    const startsDay = (
      event: Parameters<typeof paneEventShownTime>[0],
      previous: Parameters<typeof paneNeighbourShownTime>[0],
    ) =>
      startsPaneDay({
        time: paneEventShownTime(event),
        previous: paneNeighbourShownTime(previous),
      });

    expect(startsDay(first, undefined)).toBe(true);
    expect(startsDay(second, first)).toBe(false);
    expect(startsDay(nextDay, second)).toBe(true);
    expect(startsDay(after, nextDay)).toBe(true);
  });

  it("keeps a status change where it happened, between the block and the next arrival", () => {
    const history = [change("waiting", 32, "waiting")];
    const around = (
      event: Parameters<typeof paneEventTime>[0],
      previous: Parameters<typeof paneNeighbourTime>[0],
    ) =>
      statusChangesAround(history, {
        time: paneEventTime(event),
        previous: paneNeighbourTime(previous),
        next: null,
      }).before;

    expect(ids(around(second, first))).toEqual([]);
    expect(ids(around(nextDay, second))).toEqual([]);
    expect(ids(around(after, nextDay))).toEqual(["waiting"]);
  });
});
