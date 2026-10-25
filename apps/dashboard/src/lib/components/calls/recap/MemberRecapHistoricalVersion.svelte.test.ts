import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { replaceState } from "$app/navigation";
import MemberRecapHistoricalVersionHarness from "./MemberRecapHistoricalVersionHarness.svelte";

vi.mock("$app/navigation", () => ({ goto: vi.fn(), replaceState: vi.fn() }));

vi.mock("$app/paths", () => ({ resolve: (path: string) => path }));

vi.mock("$app/state", () => ({ page: { url: new URL("https://app.test/"), state: {} } }));

vi.mock("$lib/analytics", () => ({ analytics: { capture: vi.fn() } }));

vi.mock("$lib/components/calls/echo/useOneTapDoIt.svelte", () => ({
  useOneTapDoIt: () => ({ blocked: false, start: vi.fn() }),
}));

vi.mock("$lib/components/calls/panel/callChatSurface.svelte", () => ({
  provideCallChatConversation: vi.fn(),
}));

vi.mock("$lib/components/calls/recap/useRecapDecision.svelte", () => ({
  useRecapDecision: () => ({ row: null, decide: vi.fn() }),
}));

vi.mock("$lib/components/calls/recap/useRecapDelete.svelte", () => ({
  useRecapDelete: () => ({
    canDelete: false,
    deletedBy: null,
    open: false,
    pending: false,
    confirm: vi.fn(),
  }),
}));

vi.mock("$lib/components/calls/recap/useRecapFollowUp.svelte", () => ({
  useRecapFollowUp: () => ({ enabled: false, pending: false, request: vi.fn() }),
}));

vi.mock("$lib/hooks", () => ({ useTitle: vi.fn() }));

vi.mock("$lib/stores/appShell.svelte", () => ({
  useAppShellContext: () => ({ mainContent: null }),
}));

class NoopResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

const VIEWPORT_PX = 600;
const DESKTOP_PX = 1280;
const originalGeometry = Object.getOwnPropertyDescriptors(Element.prototype);

const geometry: PropertyDescriptorMap = {
  clientHeight: { configurable: true, get: () => VIEWPORT_PX },
  clientWidth: { configurable: true, get: () => DESKTOP_PX },
  scrollTop: {
    configurable: true,
    get(this: HTMLElement) {
      return this.dataset.scrollTop === undefined ? 0 : Number(this.dataset.scrollTop);
    },
    set(this: HTMLElement, value: number) {
      this.dataset.scrollTop = String(value);
    },
  },
  scrollTo: {
    configurable: true,
    writable: true,
    value(this: Element, options?: ScrollToOptions) {
      this.scrollTop = options?.top ?? 0;
      this.dispatchEvent(new Event("scroll"));
    },
  },
};

beforeAll(() => {
  vi.stubGlobal("ResizeObserver", NoopResizeObserver);
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(VIEWPORT_PX);
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(360);
  Object.defineProperties(Element.prototype, geometry);
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) =>
    setTimeout(() => callback(performance.now()), 0),
  );
  vi.stubGlobal("cancelAnimationFrame", (frame: number) => clearTimeout(frame));
});

afterEach(() => {
  cleanup();
  document.getSelection()?.removeAllRanges();
  vi.mocked(replaceState).mockClear();
});

afterAll(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  for (const name of Object.keys(geometry)) {
    const original = originalGeometry[name];

    if (original) Object.defineProperty(Element.prototype, name, original);
  }
});

const recapUrl = () =>
  new URL(
    "https://app.test/circles/launch/conversation/post-1/call/call-1/summary?pane=transcript&segment=4&transcriptVersion=1",
  );

describe("member recap transcript versions", () => {
  it("moves the transcript query from an old pin to the summary version when a citation opens", async () => {
    const onQuery = vi.fn();
    const url = recapUrl();

    vi.stubGlobal("location", url);
    render(MemberRecapHistoricalVersionHarness, { pinnedTranscriptVersion: 1, onQuery });

    await waitFor(() =>
      expect(
        onQuery.mock.calls.some(
          ([name, args]) =>
            name === "callRecap.transcriptSegments" &&
            (args as { transcriptVersion?: number }).transcriptVersion === 1,
        ),
      ).toBe(true),
    );
    await fireEvent.click(
      screen.getAllByRole("button", { name: /Jump to .* in the transcript/u })[0],
    );

    await waitFor(() => expect(replaceState).toHaveBeenCalled());
    const replaced = vi.mocked(replaceState).mock.calls.at(-1)?.[0];

    expect(replaced).toBeInstanceOf(URL);
    expect((replaced as URL).searchParams.get("transcriptVersion")).toBe("3");
    expect((replaced as URL).searchParams.get("segment")).toBe("3");
    await waitFor(() =>
      expect(
        onQuery.mock.calls.some(
          ([name, args]) =>
            name === "callRecap.transcriptSegments" &&
            (args as { transcriptVersion?: number }).transcriptVersion === 3,
        ),
      ).toBe(true),
    );
  });
});
