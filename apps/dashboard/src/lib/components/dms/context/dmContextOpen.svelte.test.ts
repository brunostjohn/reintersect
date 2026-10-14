import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  clampDmContextSize,
  DM_CONTEXT_DEFAULT_PERCENT,
  DM_CONTEXT_MAX_PERCENT,
  DM_CONTEXT_MIN_PERCENT,
  dmContextStorageKey,
  useDmContextOpen,
} from "./dmContextOpen.svelte";

const mocks = vi.hoisted(() => ({
  capture: vi.fn(),
  pushState: vi.fn(),
  userId: "user_kai",
}));

const live = $state({
  state: {} as App.PageState,
  phone: false,
});

vi.mock("$app/navigation", () => ({ pushState: mocks.pushState }));
vi.mock("$app/state", () => ({
  page: {
    get state() {
      return live.state;
    },
  },
}));
vi.mock("@reintersect/ui", () => ({
  IsPhone: class StubIsPhone {
    get current() {
      return live.phone;
    }
  },
}));
vi.mock("$lib/analytics", () => ({ analytics: { capture: mocks.capture } }));
vi.mock("$lib/components/authGuard/context", () => ({
  useAuthContext: () => ({ userId: mocks.userId }),
}));

const storedFor = (userId: string) =>
  JSON.parse(localStorage.getItem(dmContextStorageKey(userId)) ?? "null");

const forUser = (userId: string) => {
  mocks.userId = userId;

  return useDmContextOpen();
};

describe("dmContextStorageKey", () => {
  it("keeps its own per-user key", () => {
    expect(dmContextStorageKey("user_kai")).toBe(
      "reintersect::preferences::dm-context-panel::user_kai",
    );
  });
});

describe("clampDmContextSize", () => {
  it("keeps the pane inside its bounds and falls back on bad values", () => {
    expect(clampDmContextSize(10)).toBe(DM_CONTEXT_MIN_PERCENT);
    expect(clampDmContextSize(90)).toBe(DM_CONTEXT_MAX_PERCENT);
    expect(clampDmContextSize(33)).toBe(33);
    expect(clampDmContextSize(Number.NaN)).toBe(DM_CONTEXT_DEFAULT_PERCENT);
  });
});

describe("useDmContextOpen on a desktop", () => {
  beforeEach(() => {
    live.state = {};
    live.phone = false;
  });

  it("starts closed, remembers an open panel and reports the open once", () => {
    const context = forUser("user_opens");

    expect(context.open).toBe(false);

    context.show();
    context.show();

    expect(context.open).toBe(true);
    expect(storedFor("user_opens")).toEqual({ open: true });
    expect(mocks.capture).toHaveBeenCalledExactlyOnceWith("dm_context_panel_opened", {
      placement: "side",
    });
    expect(mocks.pushState).not.toHaveBeenCalled();
  });

  it("comes back open for the same person without reporting it again", () => {
    forUser("user_returns").show();
    mocks.capture.mockClear();

    expect(forUser("user_returns").open).toBe(true);
    expect(forUser("user_someone_else").open).toBe(false);
    expect(mocks.capture).not.toHaveBeenCalled();
  });

  it("closes and toggles without reporting a close", () => {
    const context = forUser("user_toggles");

    context.toggle();
    context.toggle();

    expect(context.open).toBe(false);
    expect(storedFor("user_toggles")).toEqual({ open: false });
    expect(mocks.capture).toHaveBeenCalledOnce();
  });

  it("treats a damaged stored value as closed at the default width", () => {
    localStorage.setItem(dmContextStorageKey("user_broken"), JSON.stringify({ open: "yes" }));

    const context = forUser("user_broken");

    expect(context.open).toBe(false);
    expect(context.size).toBe(DM_CONTEXT_DEFAULT_PERCENT);
  });

  it("remembers its own width beside the open flag, clamped to the pane's bounds", () => {
    const context = forUser("user_resizes");

    expect(context.size).toBe(DM_CONTEXT_DEFAULT_PERCENT);

    context.show();
    context.setSize(36);

    expect(context.size).toBe(36);
    expect(storedFor("user_resizes")).toEqual({ open: true, size: 36 });

    context.setSize(80);
    context.close();

    expect(context.size).toBe(DM_CONTEXT_MAX_PERCENT);
    expect(storedFor("user_resizes")).toEqual({ open: false, size: DM_CONTEXT_MAX_PERCENT });
    expect(forUser("user_resizes").size).toBe(DM_CONTEXT_MAX_PERCENT);
  });
});

describe("useDmContextOpen on a phone", () => {
  const back = vi.spyOn(history, "back").mockImplementation(() => undefined);

  beforeEach(() => {
    live.state = {};
    live.phone = true;
  });

  it("opens as a history entry so the back gesture closes it", () => {
    live.state = { focusReply: true };

    const context = forUser("user_phone");

    context.show();

    expect(mocks.pushState).toHaveBeenCalledExactlyOnceWith("", {
      focusReply: true,
      dmContext: true,
    });
    expect(mocks.capture).toHaveBeenCalledExactlyOnceWith("dm_context_panel_opened", {
      placement: "drawer",
    });
    expect(storedFor("user_phone")).not.toEqual({ open: true });

    live.state = { focusReply: true, dmContext: true };

    expect(context.open).toBe(true);

    context.close();

    expect(back).toHaveBeenCalledOnce();
  });

  it("ignores the desktop preference, so the drawer never opens by itself", () => {
    live.phone = false;
    forUser("user_both").show();
    mocks.capture.mockClear();
    live.phone = true;

    const context = forUser("user_both");

    expect(context.open).toBe(false);

    context.close();

    expect(back).not.toHaveBeenCalled();
  });
});
