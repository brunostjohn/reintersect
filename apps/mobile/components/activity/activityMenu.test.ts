/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import type { ActivityEntry } from "./types";
import type { ActivityActions } from "./useActivityActions";
import { m } from "@reintersect/copy/messages";
import { activityRowMenu } from "./activityMenu";

jest.mock("@reintersect/effect/schema", () =>
  jest.requireActual("../../../../packages/effect/src/schema/activityHome"),
);
jest.mock("./useActivitySubject", () => ({ closesPromise: () => false }));

const ENTRY: ActivityEntry = {
  id: "item-2",
  subjectKind: "conversation",
  subjectId: "post-1",
  reason: "waitingOnYou",
  actor: null,
  agentKind: null,
  circle: null,
  postId: "post-1",
  phase: null,
  title: "Public API rate limits",
  titleByMachine: false,
  verb: "reply",
  target: null,
  unread: true,
  needsYou: true,
  requestVerbs: [],
  summary: null,
  unavailable: false,
  deleted: false,
  lastEventAt: 1000,
};

const actionsMock = () =>
  ({
    open: jest.fn(),
    markUnread: jest.fn(),
    remove: jest.fn(),
    snooze: jest.fn(),
  }) as unknown as ActivityActions & Record<"open" | "markUnread" | "remove", jest.Mock>;

const menuOf = (entry: ActivityEntry, actions = actionsMock()) =>
  activityRowMenu({
    entry,
    actions,
    promise: { current: null, settled: true } as never,
  });

describe("activityRowMenu", () => {
  it("offers Mark read on an unread row and marks only that row", () => {
    const actions = actionsMock();
    const [read, snooze, remove] = menuOf(ENTRY, actions);

    expect(read?.label).toBe(m.activity_mark_read());
    expect(snooze?.label).toBe(m.activity_snooze());
    expect(snooze?.inline).toBe(true);
    expect(snooze?.submenu?.map(({ label }) => label)).toEqual([
      m.activity_snooze_later_today(),
      m.activity_snooze_tomorrow(),
      m.activity_snooze_next_week(),
    ]);
    expect(remove?.label).toBe(m.activity_delete());

    read?.onPress?.();

    expect(actions.open).toHaveBeenCalledWith(ENTRY);
    expect(actions.markUnread).not.toHaveBeenCalled();
  });

  it("offers Mark unread on a read row", () => {
    const actions = actionsMock();
    const [unread] = menuOf({ ...ENTRY, unread: false }, actions);

    expect(unread?.label).toBe(m.activity_mark_unread());

    unread?.onPress?.();

    expect(actions.markUnread).toHaveBeenCalled();
  });
});
