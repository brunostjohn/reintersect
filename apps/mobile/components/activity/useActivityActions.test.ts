import type { ActivityEntry } from "./types";
import { renderHook } from "@testing-library/react-native";
import { takeActivityAction } from "./activityUndo";
import { useActivityActions } from "./useActivityActions";

const mockMutate = jest.fn();

jest.mock("@reintersect/database/zero/react", () => ({ useZero: () => ({ mutate: mockMutate }) }));
jest.mock("@reintersect/zero", () => ({
  mutators: {
    activity: {
      remove: (args: unknown) => ({ name: "activity.remove", args }),
      snooze: (args: unknown) => ({ name: "activity.snooze", args }),
      unsnooze: (args: unknown) => ({ name: "activity.unsnooze", args }),
      undone: (args: unknown) => ({ name: "activity.undone", args }),
    },
  },
}));
jest.mock("@/components/circlesAll/reportedMutation", () => ({
  runReportedMutation: (run: () => unknown) => run(),
}));
jest.mock("@/lib/member", () => ({ useMyMemberId: () => "member-me" }));
jest.mock("@/lib/runMutation", () => ({ runMutation: jest.fn() }));
jest.mock("./activitySnooze", () => ({ snoozeArgs: ({ id }: { id: string }) => ({ id }) }));
jest.mock("./activityReasons", () => ({ untitledLabel: () => "Untitled" }));
jest.mock("expo-localization", () => ({ getCalendars: () => [{ timeZone: "UTC" }] }));

const ENTRY = {
  id: "item-1",
  subjectKind: "conversation",
  subjectId: "post-1",
  title: "Launch checklist",
  deleted: false,
} as ActivityEntry;

const TYPED = { source: "typed", until: 99 } as const;

const actionsOf = () => renderHook(() => useActivityActions()).result.current;

beforeEach(() => {
  mockMutate.mockClear();
  takeActivityAction();
});

describe("useActivityActions", () => {
  it("undoes a delete by restoring the row", () => {
    const actions = actionsOf();

    actions.remove(ENTRY);
    actions.undo();

    expect(mockMutate.mock.calls.map(([request]) => request.name)).toEqual([
      "activity.remove",
      "activity.undone",
    ]);
  });

  it("undoes a snooze by waking the row", () => {
    const actions = actionsOf();

    actions.snooze(ENTRY, TYPED);
    actions.undo();

    expect(mockMutate.mock.calls.map(([request]) => request.name)).toEqual([
      "activity.snooze",
      "activity.unsnooze",
    ]);
  });

  it("does nothing to an already deleted row, so undo cannot restore it", () => {
    const actions = actionsOf();
    const deleted = { ...ENTRY, deleted: true };

    actions.remove(deleted);
    actions.snooze(deleted, TYPED);
    actions.undo();

    expect(mockMutate).not.toHaveBeenCalled();
    expect(takeActivityAction()).toBeNull();
  });
});
