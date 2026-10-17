/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import { m } from "@reintersect/copy/messages";
import {
  circleChatViewFrom,
  circleViewMenuItems,
  circleViewSwitchParams,
  needsMeLabel,
} from "./circleChatViews";

describe("needsMeLabel", () => {
  it("hides the count when nothing needs the viewer", () => {
    expect(needsMeLabel(0)).toBeUndefined();
  });

  it("shows small counts as they are and caps at 9+", () => {
    expect(needsMeLabel(3)).toBe("3");
    expect(needsMeLabel(9)).toBe("9");
    expect(needsMeLabel(10)).toBe("9+");
    expect(needsMeLabel(25)).toBe("9+");
  });
});

describe("circleViewMenuItems", () => {
  it("lists the views in the web's order with the current one checked", () => {
    const items = circleViewMenuItems({ current: "chat", needsMe: undefined, onSelect: jest.fn() });

    expect(items.map(({ label }) => label)).toEqual([
      m.circle_chat_shell_nav_chat(),
      m.circle_chat_shell_nav_conversations(),
      m.circle_chat_shell_nav_board(),
      m.circle_chat_shell_nav_table(),
      m.circles_apps_label(),
    ]);
    expect(items.map(({ checked }) => checked)).toEqual([true, false, false, false, false]);
    expect(items.every((item) => !("subtitle" in item))).toBe(true);
  });

  it("puts the needs-you count under Conversations", () => {
    const items = circleViewMenuItems({ current: "chat", needsMe: "9+", onSelect: jest.fn() });

    expect(items[1]).toMatchObject({
      subtitle: m.circle_chat_shell_waiting_on_you({ count: "9+" }),
    });
  });

  it("selects the pressed view", () => {
    const onSelect = jest.fn();
    const items = circleViewMenuItems({ current: "chat", needsMe: undefined, onSelect });

    items[2]?.onPress();

    expect(onSelect).toHaveBeenCalledWith("board");
  });
});

describe("circleChatViewFrom", () => {
  it("reads a known view from the route param", () => {
    expect(circleChatViewFrom("board", "chat")).toBe("board");
    expect(circleChatViewFrom(["table", "board"], "chat")).toBe("table");
  });

  it("falls back to the route's own view for a missing or unknown param", () => {
    expect(circleChatViewFrom(undefined, "conversations")).toBe("conversations");
    expect(circleChatViewFrom("calendar", "apps")).toBe("apps");
  });
});

describe("circleViewSwitchParams", () => {
  it("names the view and clears the previous view's params", () => {
    expect(circleViewSwitchParams("table")).toEqual({
      view: "table",
      message: undefined,
      focusComposer: undefined,
      tab: undefined,
      status: undefined,
      person: undefined,
      stream: undefined,
      q: undefined,
      scope: undefined,
    });
  });
});
