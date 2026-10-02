import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import MessageCopyButtonTestHost from "./MessageCopyButtonTestHost.svelte";

const { copyTextToClipboard } = vi.hoisted(() => ({
  copyTextToClipboard: vi.fn((_text: string) => Promise.resolve()),
}));

vi.mock("@reintersect/ui", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@reintersect/ui")>()),
  copyTextToClipboard,
}));

vi.mock("@sentry/sveltekit", () => ({ captureException: vi.fn() }));

const LABEL = "Copy reply";

const button = () => screen.getByRole("button", { name: LABEL });

const liveRegion = () => button().querySelector("[aria-live]");

afterEach(() => {
  cleanup();
  copyTextToClipboard.mockReset();
  copyTextToClipboard.mockImplementation(() => Promise.resolve());
});

describe("MessageCopyButton", () => {
  it("announces a copy that succeeded", async () => {
    render(MessageCopyButtonTestHost, { text: () => "Answer.", label: LABEL });

    await fireEvent.click(button());

    await waitFor(() => expect(liveRegion()?.textContent).toBe("Copied"));
    expect(copyTextToClipboard).toHaveBeenCalledWith("Answer.");
  });

  it("announces a copy that failed in the same live region", async () => {
    copyTextToClipboard.mockImplementation(() => Promise.reject(new Error("denied")));
    render(MessageCopyButtonTestHost, { text: () => "Answer.", label: LABEL });

    const region = liveRegion();

    await fireEvent.click(button());

    await waitFor(() => expect(liveRegion()?.textContent).toBe("Copy failed. Try again."));
    expect(liveRegion()).toBe(region);
  });

  it("takes a caller's label and size", () => {
    render(MessageCopyButtonTestHost, {
      text: () => "abc123",
      label: "Copy commit hash",
      class: "h-6 w-6",
    });

    const copy = screen.getByRole("button", { name: "Copy commit hash" });

    expect(copy.classList.contains("h-6")).toBe(true);
    expect(copy.classList.contains("h-8")).toBe(false);
  });

  it("keeps focus on the button while a slow copy runs and marks it busy", async () => {
    const pending: { resolve?: (value: string) => void } = {};
    const text = vi.fn(
      () =>
        new Promise<string>((resolve) => {
          pending.resolve = resolve;
        }),
    );

    render(MessageCopyButtonTestHost, { text, label: LABEL });
    button().focus();

    await fireEvent.click(button());

    await waitFor(() => expect(button().getAttribute("aria-busy")).toBe("true"));
    expect(button().hasAttribute("disabled")).toBe(false);
    expect(document.activeElement).toBe(button());

    await fireEvent.click(button());

    expect(text).toHaveBeenCalledTimes(1);

    pending.resolve?.("Answer.");

    await waitFor(() => expect(button().hasAttribute("aria-busy")).toBe(false));
    expect(copyTextToClipboard).toHaveBeenCalledWith("Answer.");
  });
});
