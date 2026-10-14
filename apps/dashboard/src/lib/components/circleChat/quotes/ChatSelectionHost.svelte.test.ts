import { createRawSnippet, flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import ChatSelectionHost from "./ChatSelectionHost.svelte";

const mocks = vi.hoisted(() => ({ toolbar: vi.fn() }));

const anchor = $state<{ current: object | null; pickerRequested: boolean }>({
  current: null,
  pickerRequested: false,
});

vi.mock("$lib/components/textReactions/SelectionToolbar.svelte", () => ({
  default: mocks.toolbar,
}));
vi.mock("$lib/components/textReactions/selectionAnchor.svelte", () => ({
  provideSelectionAnchor: () => anchor,
}));

const body = createRawSnippet(() => ({ render: () => "<p>Message body</p>" }));

afterEach(() => {
  anchor.current = null;
  anchor.pickerRequested = false;
  document.body.replaceChildren();
});

describe("ChatSelectionHost", () => {
  it("mounts the selection toolbar only once there is a selection to act on", async () => {
    const host = mount(ChatSelectionHost, { target: document.body, props: { children: body } });
    flushSync();

    expect(document.body.textContent).toContain("Message body");
    expect(mocks.toolbar).not.toHaveBeenCalled();

    anchor.current = {};
    flushSync();

    expect(mocks.toolbar).toHaveBeenCalledTimes(1);

    await unmount(host);
  });

  it("mounts the toolbar for a reaction picker requested from the context menu", async () => {
    const host = mount(ChatSelectionHost, { target: document.body, props: { children: body } });

    anchor.pickerRequested = true;
    flushSync();

    expect(mocks.toolbar).toHaveBeenCalledTimes(1);

    await unmount(host);
  });
});
