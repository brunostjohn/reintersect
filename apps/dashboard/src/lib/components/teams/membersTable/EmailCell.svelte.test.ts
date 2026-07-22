import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import EmailCellTestHost from "$lib/components/teams/membersTable/EmailCellTestHost.svelte";

const mocks = vi.hoisted(() => ({
  copyTextToClipboard: vi.fn(),
}));

vi.mock("@reintersect/ui", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@reintersect/ui")>()),
  copyTextToClipboard: mocks.copyTextToClipboard,
}));

vi.mock("@sentry/sveltekit", () => ({ captureException: vi.fn() }));

const EMAIL = "fabia@reintersect.com";

beforeEach(() => {
  mocks.copyTextToClipboard.mockReset();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("EmailCell", () => {
  it("shows completed feedback when copying succeeds", async () => {
    vi.useFakeTimers();
    mocks.copyTextToClipboard.mockResolvedValue(undefined);

    render(EmailCellTestHost, { email: EMAIL });
    await fireEvent.click(screen.getByRole("button", { name: `Copy ${EMAIL}` }));
    await vi.advanceTimersByTimeAsync(1000);

    expect(mocks.copyTextToClipboard).toHaveBeenCalledWith(EMAIL);
    expect(screen.getByText("Copied")).toBeDefined();
  });

  it("shows failed feedback when copying fails", async () => {
    vi.useFakeTimers();
    mocks.copyTextToClipboard.mockRejectedValue(new Error("Clipboard copying failed"));

    const { container } = render(EmailCellTestHost, { email: EMAIL });
    await fireEvent.click(screen.getByRole("button", { name: `Copy ${EMAIL}` }));
    await vi.advanceTimersByTimeAsync(1000);

    expect(mocks.copyTextToClipboard).toHaveBeenCalledWith(EMAIL);
    expect(container.querySelector(".lucide-x")).not.toBeNull();
    expect(screen.queryByText("Copied")).toBeNull();
  });
});
