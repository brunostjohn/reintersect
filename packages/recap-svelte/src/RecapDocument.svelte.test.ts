import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/svelte";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import RecapPanelHost from "./RecapPanelHost.test.svelte";

class NoopResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

const DESKTOP_PX = 1280;
const PHONE_PX = 360;

const layout = { width: DESKTOP_PX };

const originalWidth = Object.getOwnPropertyDescriptor(Element.prototype, "clientWidth");

beforeAll(() => {
  vi.stubGlobal("ResizeObserver", NoopResizeObserver);
  Object.defineProperty(Element.prototype, "clientWidth", {
    configurable: true,
    get: () => layout.width,
  });
});

beforeEach(() => {
  layout.width = DESKTOP_PX;
});

afterEach(() => {
  cleanup();
});

afterAll(() => {
  vi.unstubAllGlobals();
  if (originalWidth) Object.defineProperty(Element.prototype, "clientWidth", originalWidth);
});

const panelRegion = () => screen.queryByRole("region", { name: "Transcript and chat" });

describe("the member recap's transcript and chat panel", () => {
  it("leads with the summary and opens the transcript beside it from the host's menu", async () => {
    const onPaneChange = vi.fn();
    const onPanelOpen = vi.fn();

    render(RecapPanelHost, { onPaneChange, onPanelOpen });

    expect(panelRegion()).toBeNull();

    await fireEvent.click(screen.getByRole("button", { name: "Menu transcript" }));

    expect(panelRegion()).not.toBeNull();
    expect(screen.getByTestId("transcript-list").textContent).toBe("start");
    expect(onPaneChange).toHaveBeenCalledWith("transcript");
    await waitFor(() =>
      expect(onPanelOpen).toHaveBeenCalledExactlyOnceWith({ view: "transcript", via: "button" }),
    );
  });

  it("switches tabs, with no count on chat, and tells the host", async () => {
    const onPaneChange = vi.fn();

    render(RecapPanelHost, { initialPane: "transcript", onPaneChange });

    const region = panelRegion();

    if (region === null) throw new Error("The panel opens on the pane from the URL");

    const chat = within(region).getByRole("button", { name: "Chat" });

    await fireEvent.click(chat);

    expect(chat.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByTestId("chat-list")).toBeTruthy();
    expect(onPaneChange).toHaveBeenCalledWith("chat");
  });

  it("closes with Escape and drops the pane from the host", async () => {
    const onPaneChange = vi.fn();

    render(RecapPanelHost, { initialPane: "chat", onPaneChange });

    expect(panelRegion()).not.toBeNull();

    await fireEvent.keyDown(window, { key: "Escape" });

    expect(onPaneChange).toHaveBeenCalledWith("summary");
    await waitFor(() => expect(panelRegion()).toBeNull());
  });

  it("closes from its close button", async () => {
    render(RecapPanelHost, { initialPane: "transcript" });

    await fireEvent.click(screen.getByRole("button", { name: "Close transcript and chat" }));

    await waitFor(() => expect(panelRegion()).toBeNull());
  });

  it("opens the transcript at a cited line from a summary time chip", async () => {
    const onCite = vi.fn();
    const onPanelOpen = vi.fn();

    render(RecapPanelHost, { onCite, onPanelOpen });

    await fireEvent.click(screen.getByRole("button", { name: "Jump to 1:18 in the transcript" }));

    expect(onCite).toHaveBeenCalledWith(6);
    expect(screen.getByTestId("transcript-list").textContent).toBe("6");
    await waitFor(() =>
      expect(onPanelOpen).toHaveBeenCalledExactlyOnceWith({ view: "transcript", via: "timestamp" }),
    );
  });

  it("opens straight onto a permalinked line and reports it once", async () => {
    const onPanelOpen = vi.fn();

    render(RecapPanelHost, { focusSeq: 2, onPanelOpen });

    expect(screen.getByTestId("transcript-list").textContent).toBe("2");
    await waitFor(() =>
      expect(onPanelOpen).toHaveBeenCalledExactlyOnceWith({ view: "transcript", via: "permalink" }),
    );
  });

  it("covers a phone's summary with a modal sheet opened from the text links", async () => {
    layout.width = PHONE_PX;

    const { container } = render(RecapPanelHost);
    const link = container.querySelector<HTMLElement>('[data-recap-panel-link="chat"]');

    if (link === null) throw new Error("The header has a chat link");

    await fireEvent.click(link);

    const sheet = await screen.findByRole("dialog", { name: "Transcript and chat" });

    expect(sheet.getAttribute("aria-modal")).toBe("true");
    expect(link.getAttribute("aria-expanded")).toBe("true");
    expect(container.querySelector<HTMLElement>("[class*='@container/recap']")?.inert).toBe(true);
  });
});
