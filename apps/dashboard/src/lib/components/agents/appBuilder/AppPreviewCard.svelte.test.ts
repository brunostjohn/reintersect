import type { AppTabOpener } from "$lib/components/agents/panel/app/types";
import { cleanup, createEvent, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import Harness from "./AppPreviewCardHarness.test.svelte";

const opener = (opens: boolean): AppTabOpener => ({
  canOpen: vi.fn(() => opens),
  open: vi.fn(() => opens),
});

const click = async (init: MouseEventInit = {}) => {
  const link = screen.getByRole("link", { name: "Open playground" });
  const event = createEvent.click(link, { button: 0, ...init });

  await fireEvent(link, event);

  return event;
};

afterEach(cleanup);

describe("AppPreviewCard in an agent chat", () => {
  it("opens the App tab on that app instead of leaving the conversation", async () => {
    const tabs = opener(true);
    render(Harness, { opener: tabs });

    const event = await click();

    expect(tabs.open).toHaveBeenCalledExactlyOnceWith({
      appId: "app-standup-poll",
      source: "card",
    });
    expect(event.defaultPrevented).toBe(true);
  });

  it("keeps a modified click as a link to the full playground", async () => {
    const tabs = opener(true);
    render(Harness, { opener: tabs });

    const event = await click({ metaKey: true });

    expect(tabs.open).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(false);
  });

  it("follows the link when the App tab can't open", async () => {
    const tabs = opener(false);
    render(Harness, { opener: tabs });

    const event = await click();

    expect(tabs.open).toHaveBeenCalledOnce();
    expect(event.defaultPrevented).toBe(false);
  });

  it("stays a plain link outside a conversation", async () => {
    render(Harness, {});

    const event = await click();

    expect(event.defaultPrevented).toBe(false);
    expect(screen.getByRole("link", { name: "Open playground" }).getAttribute("href")).toBe(
      "/dev/app-standup-poll?version=version-standup-poll-3",
    );
  });
});
