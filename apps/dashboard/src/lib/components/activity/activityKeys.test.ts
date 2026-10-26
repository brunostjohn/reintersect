// @vitest-environment jsdom

import { describe, expect, it, vi } from "vitest";
import { activityKeydown } from "./activityKeys";

const handlers = () => ({
  move: vi.fn(),
  commit: vi.fn(),
  remove: vi.fn(),
  markUnread: vi.fn(),
});

const press = (key: string, init: KeyboardEventInit = {}) =>
  new KeyboardEvent("keydown", { key, cancelable: true, ...init });

describe("activityKeydown", () => {
  it("maps j/k and the arrows to moves, Enter to open, e to delete and u to mark unread", () => {
    const actions = handlers();
    const onkeydown = activityKeydown(actions);

    for (const key of ["j", "ArrowDown", "k", "ArrowUp", "Enter", "e", "u"]) onkeydown(press(key));

    expect(actions.move.mock.calls).toEqual([[1], [1], [-1], [-1]]);
    expect(actions.commit).toHaveBeenCalledOnce();
    expect(actions.remove).toHaveBeenCalledOnce();
    expect(actions.markUnread).toHaveBeenCalledOnce();
  });

  it("leaves modified keys and other keys to the browser", () => {
    const actions = handlers();
    const onkeydown = activityKeydown(actions);
    const copy = press("e", { metaKey: true });
    const other = press("x");

    onkeydown(copy);
    onkeydown(press("j", { ctrlKey: true }));
    onkeydown(press("u", { altKey: true }));
    onkeydown(other);

    expect(actions.remove).not.toHaveBeenCalled();
    expect(actions.move).not.toHaveBeenCalled();
    expect(actions.markUnread).not.toHaveBeenCalled();
    expect(copy.defaultPrevented).toBe(false);
    expect(other.defaultPrevented).toBe(false);
  });
});
