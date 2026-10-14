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
  id: "handled",
  subjectId: "conversation",
  subjectKind: "conversation",
  tier: "needsYou",
  reason: "waitingOnYou",
  title: "A reply",
  titleByMachine: false,
  state: "done",
  newCount: 0,
  urgency: 0,
  reasonAt: 10,
  lastEventAt: 10,
});

beforeEach(() => mutate.mockClear());

describe("Activity Done undo", () => {
  it("dismisses a handled item and undoes locally without reopening it", () => {
    const actions = useActivityActions();
    actions.done(entry, "button");

    expect(actions.last?.id).toBe(entry.id);
    expect(actions.undo()).toBe(entry.id);
    expect(mutate).not.toHaveBeenCalled();
    expect(actions.undo()).toBeNull();
  });

  it("still completes and reopens an actionable item", () => {
    const actions = useActivityActions();
    actions.done({ ...entry, state: "new" }, "button");
    expect(mutate).toHaveBeenCalledWith(mutators.activity.done, { id: entry.id, via: "button" });

    expect(actions.undo()).toBe(entry.id);
    expect(mutate).toHaveBeenCalledWith(mutators.activity.undone, { id: entry.id });
  });

  it("dismisses and restores a handled item through Snooze without reviving it", () => {
    const actions = useActivityActions();
    actions.snooze(entry, { source: "typed", until: 1000 });

    expect(actions.undo()).toBe(entry.id);
    expect(mutate).not.toHaveBeenCalled();
  });

  it("still snoozes and unsnoozes an actionable item", () => {
    const actions = useActivityActions();
    actions.snooze({ ...entry, state: "new" }, { source: "typed", until: 1000 });
    expect(mutate).toHaveBeenCalledWith(mutators.activity.snooze, {
      id: entry.id,
      preset: null,
      until: 1000,
    });

    expect(actions.undo()).toBe(entry.id);
    expect(mutate).toHaveBeenCalledWith(mutators.activity.unsnooze, { id: entry.id });
  });
});
