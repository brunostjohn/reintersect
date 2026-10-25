import { CALL_RECAP_TRANSCRIPT_PAGE_SIZE } from "@reintersect/zero";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import RecapDocumentPlayground from "./RecapDocumentPlayground.svelte";
import { RECAP_STORY_CALL_ID, RECAP_STORY_TEAM_ID } from "./recapStoryZero.svelte";

class NoopResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

const VIEWPORT_PX = 600;
const DESKTOP_PX = 1280;

const scrollTops = new WeakMap<Element, number>();

const geometry: PropertyDescriptorMap = {
  clientHeight: { configurable: true, get: () => VIEWPORT_PX },
  clientWidth: { configurable: true, get: () => DESKTOP_PX },
  scrollTop: {
    configurable: true,
    get(this: Element) {
      return scrollTops.get(this) ?? 0;
    },
    set(this: Element, value: number) {
      scrollTops.set(this, value);
    },
  },
  scrollTo: {
    configurable: true,
    writable: true,
    value(this: Element, options?: ScrollToOptions) {
      scrollTops.set(this, options?.top ?? 0);
      this.dispatchEvent(new Event("scroll"));
    },
  },
};

const originalGeometry = Object.getOwnPropertyDescriptors(Element.prototype);

beforeAll(() => {
  vi.stubGlobal("ResizeObserver", NoopResizeObserver);
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(VIEWPORT_PX);
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(360);
  Object.defineProperties(Element.prototype, geometry);
});

afterEach(() => {
  cleanup();
});

afterAll(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  for (const name of Object.keys(geometry)) {
    const original = originalGeometry[name];

    if (original) Object.defineProperty(Element.prototype, name, original);
  }
});

describe("member recap document", () => {
  it("gives members breadcrumbs and a rail of Share and the recap menu only", () => {
    render(RecapDocumentPlayground, { followUp: true });

    expect(screen.getByRole("navigation", { name: "breadcrumb" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Recap actions" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Share" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Draft a follow-up" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Copy as markdown" })).toBeNull();
    expect(screen.queryByText("Open the conversation")).toBeNull();
  });

  it("ends the breadcrumbs with the call's day and keeps the circle out of the meta line", () => {
    const { container } = render(RecapDocumentPlayground);

    const crumbs = screen.getByRole("navigation", { name: "breadcrumb" });

    expect(crumbs.textContent).toMatch(/Meeting · /u);
    expect(crumbs.textContent).not.toContain("Importer launch plan");
    expect(container.querySelector("header")?.textContent).not.toContain("Product");
  });

  it("lines the member breadcrumbs up with the conversation header row", () => {
    render(RecapDocumentPlayground);

    const breadcrumbs = screen.getByRole("navigation", { name: "breadcrumb" });

    expect(breadcrumbs.querySelector("ol")?.classList).toContain("lg:min-h-10");
    expect(breadcrumbs.querySelector("ol")?.classList).toContain("lg:items-center");
    expect(breadcrumbs.closest("[class*='@container/recap']")?.classList).toContain("lg:pt-2");
  });

  it("keeps the member recap free of attribution", () => {
    render(RecapDocumentPlayground);

    expect(screen.queryByText("Transcribed and summarised with Reintersect")).toBeNull();
  });

  it("leads with the summary and queries no list until the panel opens", async () => {
    const onQuery = vi.fn();
    const onPaneChange = vi.fn();
    const { container } = render(RecapDocumentPlayground, { onQuery, onPaneChange });

    expect(document.querySelector("[data-recap-scroller]")).toBeNull();
    expect(onQuery).not.toHaveBeenCalledWith("callRecap.transcriptSegments", expect.anything());

    const chat = container.querySelector<HTMLElement>('[data-recap-panel-link="chat"]');

    if (chat === null) throw new Error("The header has a chat link");

    await fireEvent.click(chat);

    expect(onPaneChange).toHaveBeenCalledWith("chat");
    await waitFor(() => expect(screen.getByText("Doc link is in the conversation.")).toBeTruthy());
  });

  it("lists the transcript from the recap's Zero pages", async () => {
    const onQuery = vi.fn();

    render(RecapDocumentPlayground, { onQuery, initialPane: "transcript" });

    await waitFor(() =>
      expect(
        document.querySelector('[data-recap-scroller="transcript"] [data-seg="0"]'),
      ).not.toBeNull(),
    );
    expect(onQuery).toHaveBeenCalledWith(
      "callRecap.transcriptSegments",
      expect.objectContaining({
        callId: RECAP_STORY_CALL_ID,
        teamId: RECAP_STORY_TEAM_ID,
        transcriptVersion: 0,
        dir: "forward",
        limit: CALL_RECAP_TRANSCRIPT_PAGE_SIZE,
        start: null,
      }),
    );
  });

  it("resolves a deep-linked segment by its seq", async () => {
    const onQuery = vi.fn();

    render(RecapDocumentPlayground, { focusSeq: 6, onQuery });

    await waitFor(() =>
      expect(onQuery).toHaveBeenCalledWith(
        "callRecap.transcriptSegment",
        expect.objectContaining({ callId: RECAP_STORY_CALL_ID, seq: 6 }),
      ),
    );
  });

  it("lists the chat with its whole-message reactions", async () => {
    render(RecapDocumentPlayground, { initialPane: "chat" });

    await waitFor(() => expect(screen.getByText("Doc link is in the conversation.")).toBeTruthy());
    expect(document.querySelector('[data-recap-scroller="chat"]')?.textContent).toContain("🙏");
  });

  it("offers a retry when the summary failed", () => {
    render(RecapDocumentPlayground, { phase: "failed" });

    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  });
});
