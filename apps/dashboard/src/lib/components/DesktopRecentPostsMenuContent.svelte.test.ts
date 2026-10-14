import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import DesktopRecentPostsMenuContent from "$lib/components/DesktopRecentPostsMenuContent.test.svelte";

const zeroQuery = vi.hoisted(() => ({
  getter: undefined as undefined | (() => unknown),
}));

vi.mock("$app/navigation", () => ({
  afterNavigate: vi.fn(),
  beforeNavigate: vi.fn(),
  goto: vi.fn(),
}));

vi.mock("$app/paths", () => ({
  resolve: (path: string) => path,
}));

vi.mock("$app/state", () => ({
  page: { url: new URL("https://app.reintersect.com/circles/general") },
}));

vi.mock("$lib/components/zero", () => ({
  useZeroQuery: (getter: () => unknown) => {
    zeroQuery.getter = getter;
    return { current: [], error: undefined, loading: false };
  },
}));

beforeEach(() => {
  vi.clearAllMocks();
  zeroQuery.getter = undefined;
  vi.mocked(localStorage.getItem).mockReturnValue(
    JSON.stringify([
      { postId: "post-1", visitedAt: Date.now() },
      { postId: "post-2", visitedAt: Date.now() - 1 },
    ]),
  );
});

afterEach(cleanup);

describe("DesktopRecentPostsMenuContent", () => {
  it("prefetches on hover and keeps the query active while the menu is open", async () => {
    render(DesktopRecentPostsMenuContent, { workspaceMemberId: "member-1" });
    const trigger = screen.getByRole("button", { name: "Recent conversations" });

    expect(zeroQuery.getter?.()).toBeUndefined();

    await fireEvent.pointerEnter(trigger);
    await fireEvent.focus(trigger);
    await fireEvent.pointerLeave(trigger);
    await tick();

    expect(zeroQuery.getter?.()).not.toBeUndefined();

    await fireEvent.blur(trigger);
    await tick();

    expect(zeroQuery.getter?.()).toBeUndefined();

    await fireEvent.pointerEnter(trigger);
    await fireEvent.focus(trigger);
    await fireEvent.blur(trigger);
    await tick();

    expect(zeroQuery.getter?.()).not.toBeUndefined();

    await fireEvent.pointerLeave(trigger);
    await tick();

    expect(zeroQuery.getter?.()).toBeUndefined();

    await fireEvent.pointerEnter(trigger);
    await fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false, pointerType: "mouse" });
    await fireEvent.pointerLeave(trigger);
    await tick();

    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect((trigger as HTMLButtonElement).disabled).toBe(false);
    expect(zeroQuery.getter?.()).not.toBeUndefined();
    expect(screen.getByText("No recent conversations available.")).toBeTruthy();
  });
});
