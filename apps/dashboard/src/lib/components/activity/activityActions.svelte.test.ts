import { mutators } from "@reintersect/zero";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useActivityActions } from "./activityActions.svelte";
import { activityEntryOf } from "./activityEntry";

const mutate = vi.hoisted(() => vi.fn());

vi.mock("$lib/components/zero", () => ({
  useZeroMutation: (options: () => { mutator: unknown }) => ({
    mutate: (args: unknown) => {
      mutate(options().mutator, args);

      return Promise.resolve();
    },
  }),
}));

const entry = activityEntryOf({
  id: "reply",
  subjectId: "conversation",
  subjectKind: "conversation",
  reason: "waitingOnYou",
  title: "A reply",
  titleByMachine: false,
  unread: true,
  hasOpenRequest: true,
  lastEventAt: 10,
});

beforeEach(() => mutate.mockClear());

describe("Activity actions", () => {
  it("opens only unread rows", () => {
    const actions = useActivityActions();
    actions.open(entry);
    actions.open({ ...entry, unread: false });

    expect(mutate.mock.calls).toEqual([[mutators.activity.open, { id: entry.id }]]);
  });

  it("deletes a row and undoes the delete", () => {
    const actions = useActivityActions();
    actions.remove(entry);
    expect(mutate).toHaveBeenCalledWith(mutators.activity.remove, { id: entry.id });

    expect(actions.undo()).toMatchObject({ id: entry.id, leaves: true });
    expect(mutate).toHaveBeenCalledWith(mutators.activity.undone, { id: entry.id });
    expect(actions.undo()).toBeNull();
  });

  it("snoozes and unsnoozes a row", () => {
    const actions = useActivityActions();
    actions.snooze(entry, { source: "typed", until: 1000 });
    expect(mutate).toHaveBeenCalledWith(mutators.activity.snooze, {
      id: entry.id,
      preset: null,
      until: 1000,
    });

    expect(actions.undo()?.kind).toBe("snoozed");
    expect(mutate).toHaveBeenCalledWith(mutators.activity.unsnooze, { id: entry.id });
  });

  it("closes a promise without hiding its row and reopens it on undo", () => {
    const actions = useActivityActions();
    const promise = { ...entry, subjectKind: "promise" as const, subjectId: "promise-1" };
    actions.promiseDone(promise);

    expect(actions.last).toMatchObject({ kind: "done", leaves: false });
    actions.undo();
    expect(mutate).toHaveBeenCalledWith(mutators.promise.reopen, { id: "promise-1" });
  });

  it("runs a bulk action under a fresh id and undoes that same action", () => {
    const actions = useActivityActions();
    actions.deleteAllRead();

    const [[mutator, args]] = mutate.mock.calls as [[unknown, { id: string }]];
    expect(mutator).toBe(mutators.activity.deleteAllRead);
    expect(actions.last).toMatchObject({ kind: "deletedAllRead", bulkId: args.id, leaves: false });

    actions.undo();
    expect(mutate).toHaveBeenLastCalledWith(mutators.activity.undoBulk, { id: args.id });
  });

  it("does not delete, snooze or mark unread a row that is already deleted", () => {
    const actions = useActivityActions();
    actions.remove({ ...entry, deleted: true });
    actions.snooze({ ...entry, deleted: true }, { source: "typed", until: 99 });
    actions.markUnread({ ...entry, deleted: true });

    expect(mutate).not.toHaveBeenCalled();
  });

  it("offers no undo for a row that was already deleted, so undo can't restore it", () => {
    const actions = useActivityActions();
    actions.remove({ ...entry, deleted: true });
    actions.snooze({ ...entry, deleted: true }, { source: "typed", until: 99 });

    expect(actions.last).toBeNull();
    expect(actions.undo()).toBeNull();
    expect(mutate).not.toHaveBeenCalled();
  });
});
