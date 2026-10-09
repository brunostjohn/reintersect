import { m } from "@reintersect/copy/messages";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import ShareLinkDialog, { type ShareLinkDialogCopy } from "./ShareLinkDialog.svelte";

const mocks = vi.hoisted(() => ({ toastError: vi.fn(), toastSuccess: vi.fn() }));

vi.mock("svelte-sonner", () => ({
  toast: { error: mocks.toastError, success: mocks.toastSuccess },
}));

const LINK = "https://shared.reintersect.com/call/token-1";

const COPY: ShareLinkDialogCopy = {
  title: m.public_links_dialog_title_post(),
  description: m.public_links_dialog_description(),
  offTitle: m.public_links_dialog_off_title(),
  offHint: m.public_links_dialog_off_hint(),
  onTitle: m.public_links_dialog_on_title(),
  onHint: m.public_links_dialog_on_hint_post(),
  linkLabel: m.public_links_dialog_link_label(),
  create: m.public_links_dialog_create(),
  creating: m.public_links_dialog_creating(),
  stop: m.public_links_dialog_stop(),
};

const noop = () => undefined;

const renderDialog = (onCopy: (link: string) => Promise<void> | void) =>
  render(ShareLinkDialog, {
    props: {
      open: true,
      link: LINK,
      pending: null,
      copy: COPY,
      onCreate: noop,
      onStop: noop,
      onCopy,
    },
  });

const copyButton = () => screen.findByRole("button", { name: m.common_actions_copy() });

const announcement = (button: HTMLElement) => button.querySelector("[aria-live]")?.textContent;

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("ShareLinkDialog", () => {
  it("morphs to Copied after a caller's synchronous copy, like the recap's", async () => {
    const onCopy = vi.fn(noop);

    renderDialog(onCopy);

    const copy = await copyButton();

    await fireEvent.click(copy);

    await waitFor(() => expect(announcement(copy)).toBe(m.common_status_copied()));
    expect(onCopy).toHaveBeenCalledWith(LINK);
    expect(mocks.toastSuccess).not.toHaveBeenCalled();
  });

  it("marks the button busy while the copy runs and ignores a second click", async () => {
    const pending: { resolve?: () => void } = {};
    const onCopy = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          pending.resolve = resolve;
        }),
    );

    renderDialog(onCopy);

    const copy = await copyButton();

    await fireEvent.click(copy);

    await waitFor(() => expect(copy.getAttribute("aria-busy")).toBe("true"));

    await fireEvent.click(copy);

    expect(onCopy).toHaveBeenCalledTimes(1);

    pending.resolve?.();

    await waitFor(() => expect(announcement(copy)).toBe(m.common_status_copied()));
    expect(copy.hasAttribute("aria-busy")).toBe(false);
  });

  it("shows the failed state and the error toast when the copy rejects", async () => {
    renderDialog(() => Promise.reject(new Error("denied")));

    const copy = await copyButton();

    await fireEvent.click(copy);

    await waitFor(() => expect(announcement(copy)).toBe(m.common_feedback_copy_failed_try_again()));
    expect(mocks.toastError).toHaveBeenCalledWith(m.common_feedback_couldnt_copy_link());
  });
});
