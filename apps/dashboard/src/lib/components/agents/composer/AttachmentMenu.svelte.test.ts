import { cleanup, render, screen, waitFor } from "@testing-library/svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AttachmentMenu from "$lib/components/agents/composer/AttachmentMenu.svelte";

vi.mock("svelte-sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const createAttachments = () => ({
  add: vi.fn(),
  remove: vi.fn(() => Promise.resolve()),
  retry: vi.fn(),
  take: vi.fn(),
  finalize: vi.fn(() => Promise.resolve<string[]>([])),
  putBack: vi.fn(),
  release: vi.fn(),
  userMessageId: "message-1",
  items: [],
  hasAttachments: false,
  isReady: true,
});

const openMenu = async () => {
  screen.getByRole("button", { name: "Add attachment" }).click();

  return await waitFor(() => screen.getByRole("button", { name: "Add photos or files" }));
};

beforeEach(cleanup);

describe("AttachmentMenu", () => {
  it("keeps the hidden file input out of the tab order", () => {
    render(AttachmentMenu, { props: { attachments: createAttachments() } });

    expect(screen.getByLabelText("Choose attachments").getAttribute("tabindex")).toBe("-1");
  });

  it("moves focus onto the first menu item when the menu opens", async () => {
    render(AttachmentMenu, { props: { attachments: createAttachments() } });
    const picker = await openMenu();

    await waitFor(() => expect(document.activeElement).toBe(picker));
  });

  it("opens the file picker from the menu item", async () => {
    render(AttachmentMenu, { props: { attachments: createAttachments() } });
    const click = vi.spyOn(screen.getByLabelText("Choose attachments"), "click");
    const picker = await openMenu();

    picker.click();

    await waitFor(() => expect(click).toHaveBeenCalledTimes(1));
  });
});
