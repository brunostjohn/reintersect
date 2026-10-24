import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import StepDeviceCode from "$lib/components/ui/settings/parts/agents/connect/StepDeviceCode.svelte";

const mocks = vi.hoisted(() => ({
  copyTextToClipboard: vi.fn(),
  poll: { data: undefined as unknown, error: null as unknown, isFetching: false },
}));

vi.mock("@reintersect/ui", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@reintersect/ui")>()),
  copyTextToClipboard: mocks.copyTextToClipboard,
}));

vi.mock("@sentry/sveltekit", () => ({ captureException: vi.fn() }));

vi.mock("$lib/effect", () => ({
  eq: { queryOptions: (options: unknown) => options },
  ModelRPCClient: {},
}));

vi.mock("@tanstack/svelte-query", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/svelte-query")>();

  return { ...actual, createQuery: () => mocks.poll };
});

const USER_CODE = "WDJB-XKFQ";
const VERIFICATION_URL = "https://auth.openai.com/codex/device";

interface RenderOverrides extends Record<string, unknown> {
  flow?: Record<string, unknown>;
}

const renderStep = ({ flow, ...props }: RenderOverrides = {}) =>
  render(StepDeviceCode, {
    provider: "OpenAICodex",
    owner: "personal",
    step: 1,
    onOpened: vi.fn(),
    onConnected: vi.fn(),
    onExpired: vi.fn(),
    onFailure: vi.fn(),
    onUseLinkInstead: vi.fn(),
    ...props,
    flow: {
      _tag: "Device",
      userCode: USER_CODE,
      verificationUrl: VERIFICATION_URL,
      intervalSeconds: 5,
      expiresAt: Date.now() + 900_000,
      ...flow,
    },
  });

const continueButton = () =>
  screen.getByRole("button", { name: "Copy code and continue" }) as HTMLButtonElement;

const fireManualCopy = async (target: Element) => {
  const setData = vi.fn();
  const event = new Event("copy", { bubbles: true, cancelable: true });

  Object.defineProperty(event, "clipboardData", { configurable: true, value: { setData } });
  await fireEvent(target, event);

  return { event, setData };
};

beforeEach(() => {
  mocks.copyTextToClipboard.mockReset().mockResolvedValue(undefined);
  mocks.poll.data = undefined;
  mocks.poll.error = null;
  mocks.poll.isFetching = false;
  vi.stubGlobal("open", vi.fn());
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("StepDeviceCode", () => {
  it("takes the code with them in the same press that opens the page", async () => {
    renderStep();

    await fireEvent.click(continueButton());

    expect(mocks.copyTextToClipboard).toHaveBeenCalledWith(USER_CODE);
    expect(window.open).toHaveBeenCalledTimes(1);
  });

  it("opens the tab without waiting on the clipboard", async () => {
    mocks.copyTextToClipboard.mockReturnValue(new Promise(() => {}));

    renderStep();

    await fireEvent.click(continueButton());

    expect(window.open).toHaveBeenCalledTimes(1);
  });

  it("puts the whole code on the clipboard when the cells are copied by hand", async () => {
    renderStep();

    const { event, setData } = await fireManualCopy(screen.getByTestId("device-code"));

    expect(setData).toHaveBeenCalledWith("text/plain", USER_CODE);
    expect(event.defaultPrevented).toBe(true);
  });

  it("says so when the clipboard refuses, rather than leaving you empty-handed", async () => {
    vi.useFakeTimers();
    mocks.copyTextToClipboard.mockRejectedValue(new Error("Clipboard copying is unavailable"));

    renderStep();

    await fireEvent.click(continueButton());
    await vi.advanceTimersByTimeAsync(0);

    expect(window.open).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("alert").textContent).toContain("copy it yourself");
  });

  it("opens exactly one tab however many times the button is pressed", async () => {
    const onOpened = vi.fn();
    renderStep({ onOpened });

    const button = continueButton();

    await fireEvent.click(button);
    await fireEvent.click(button);

    expect(window.open).toHaveBeenCalledTimes(1);
    expect(onOpened).toHaveBeenCalledTimes(1);
  });

  it("replaces the body with a waiting state instead of another Continue", async () => {
    renderStep();

    await fireEvent.click(continueButton());

    expect(screen.queryByRole("button", { name: /continue/i })).toBeNull();
    expect(screen.getByRole("status").textContent).toContain("Waiting for approval");
    expect(screen.getByTestId("device-code").textContent).toContain("W");
  });

  it("leads with the waiting state when the parent says the step advanced", () => {
    renderStep({ step: 2 });

    expect(screen.queryByRole("button", { name: /continue/i })).toBeNull();
    expect(screen.getByRole("status")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Reopen the page" })).toBeTruthy();
  });

  it("does not put the ticking countdown inside a live region", () => {
    renderStep({ step: 2 });

    expect(screen.getByRole("timer").textContent).toMatch(/\d+:\d{2}/);

    for (const live of document.querySelectorAll('[aria-live], [role="status"]')) {
      expect(live.textContent ?? "").not.toMatch(/\d+:\d{2}/);
    }
  });

  it("reports expiry from the countdown, once, without waiting for a poll", async () => {
    vi.useFakeTimers();
    const onExpired = vi.fn();
    renderStep({ onExpired, flow: { expiresAt: Date.now() + 2000 } });

    await vi.advanceTimersByTimeAsync(3000);
    expect(onExpired).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(60_000);
    expect(onExpired).toHaveBeenCalledTimes(1);
  });

  it("will not send you off with a code that is already dead", () => {
    renderStep({ flow: { expiresAt: Date.now() - 1000 } });

    expect(continueButton().disabled).toBe(true);
  });

  it("shows a re-check indicator while a poll is in flight", () => {
    mocks.poll.isFetching = true;
    const { container } = renderStep({ step: 2 });

    expect(container.querySelector(".lucide-loader-circle.animate-spin")).not.toBeNull();
  });

  it("hands up whether the approval added an account or refreshed one", () => {
    mocks.poll.data = { _tag: "Authorized", email: { _tag: "None" }, outcome: "Updated" };
    const onConnected = vi.fn();

    renderStep({ step: 2, onConnected });

    expect(onConnected).toHaveBeenCalledExactlyOnceWith("Updated");
  });
});
