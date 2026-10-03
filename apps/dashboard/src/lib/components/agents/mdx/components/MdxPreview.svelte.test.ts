import { cleanup, createEvent, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import Harness from "./MdxPreviewHarness.test.svelte";

const HOSTNAME = "5173-main-acme-clx123abc456.previews.reintersect.com";

vi.mock("@reintersect/zero", () => ({
  queries: { ai: { codingPreviews: () => ({ table: "preview" }) } },
}));

vi.mock("$lib/components/zero", () => ({
  useZeroQuery: () => ({
    current: [
      {
        id: "preview-1",
        hostname: "5173-main-acme-clx123abc456.previews.reintersect.com",
        state: "Active",
        sandbox: { state: "Running" },
      },
    ],
    complete: true,
  }),
}));

const opener = (canOpen: boolean) => ({
  available: canOpen,
  canOpen: vi.fn(() => canOpen),
  open: vi.fn(() => true),
});

const click = async (init: MouseEventInit = {}) => {
  const link = screen.getByRole("link");
  const event = createEvent.click(link, { button: 0, ...init });

  await fireEvent(link, event);

  return event;
};

afterEach(cleanup);

describe("MdxPreview in an agent chat", () => {
  it("opens the preview beside the conversation at the card's page", async () => {
    const navigator = opener(true);
    render(Harness, { url: `https://${HOSTNAME}/checkout?step=2`, navigator });

    const event = await click();

    expect(navigator.open).toHaveBeenCalledExactlyOnceWith({
      previewId: "preview-1",
      path: "/checkout?step=2",
      source: "card",
    });
    expect(event.defaultPrevented).toBe(true);
  });

  it("leaves the tab where it is for a card that points at the app's root", async () => {
    const navigator = opener(true);
    render(Harness, { url: `https://${HOSTNAME}`, navigator });

    await click();

    expect(navigator.open).toHaveBeenCalledExactlyOnceWith({
      previewId: "preview-1",
      path: undefined,
      source: "card",
    });
  });

  it("keeps a modified click as a new browser tab", async () => {
    const navigator = opener(true);
    render(Harness, { url: `https://${HOSTNAME}`, navigator });

    const event = await click({ metaKey: true });

    expect(navigator.open).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(false);
  });

  it("stays a plain link where the browser tab is off or absent", async () => {
    const navigator = opener(false);
    render(Harness, { url: `https://${HOSTNAME}`, navigator });

    expect((await click()).defaultPrevented).toBe(false);
    expect(navigator.open).not.toHaveBeenCalled();
    cleanup();

    render(Harness, { url: `https://${HOSTNAME}` });

    expect((await click()).defaultPrevented).toBe(false);
    expect(screen.getByRole("link").getAttribute("target")).toBe("_blank");
  });
});
