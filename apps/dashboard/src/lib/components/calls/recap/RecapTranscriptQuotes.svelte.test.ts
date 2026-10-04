import { recapTranscriptFixture } from "@reintersect/recap-svelte/fixtures";
import { makeCallQuoteNode, makeCallSummaryQuoteNode } from "@reintersect/tiptap/isomorphic";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import RecapTranscriptQuotesPlayground from "./RecapTranscriptQuotesPlayground.svelte";
import {
  RECAP_QUOTE_CALL_ID,
  RECAP_QUOTE_POST_ID,
  RECAP_TIMELINE_ORIGIN_MS,
} from "./recapQuoteFixtures";

class NoopResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

const VIEWPORT_PX = 600;

const RANGE_RECT = new DOMRect(10, 10, 120, 20);

class FakeClipboardItem {
  readonly data: Record<string, Blob>;

  constructor(data: Record<string, Blob>) {
    this.data = data;
  }
}

const originalClipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard");

const originalClipboardItem = Object.getOwnPropertyDescriptor(globalThis, "ClipboardItem");

const geometry: PropertyDescriptorMap = {
  clientHeight: { configurable: true, get: () => VIEWPORT_PX },
  scrollHeight: {
    configurable: true,
    get(this: Element) {
      const sizer = this.firstElementChild;

      return sizer instanceof HTMLElement ? Number.parseFloat(sizer.style.height) || 0 : 0;
    },
  },
};

const originalElement = Object.getOwnPropertyDescriptors(Element.prototype);

const readBlob = (blob: Blob | undefined) =>
  new Promise<string>((resolve, reject) => {
    if (blob === undefined) {
      reject(new Error("Nothing was written for that type"));
      return;
    }

    const reader = new FileReader();

    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(blob);
  });

beforeAll(() => {
  vi.stubGlobal("ResizeObserver", NoopResizeObserver);
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(VIEWPORT_PX);
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(360);
  Object.defineProperties(Element.prototype, geometry);
  Object.defineProperty(Range.prototype, "getClientRects", {
    configurable: true,
    value: () => [RANGE_RECT],
  });
  Object.defineProperty(Range.prototype, "getBoundingClientRect", {
    configurable: true,
    value: () => RANGE_RECT,
  });
});

afterEach(() => {
  cleanup();
  document.getSelection()?.removeAllRanges();
  if (originalClipboard === undefined) Reflect.deleteProperty(navigator, "clipboard");
  else Object.defineProperty(navigator, "clipboard", originalClipboard);
  if (originalClipboardItem === undefined) Reflect.deleteProperty(globalThis, "ClipboardItem");
  else Object.defineProperty(globalThis, "ClipboardItem", originalClipboardItem);
});

afterAll(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  Reflect.deleteProperty(Range.prototype, "getClientRects");
  Reflect.deleteProperty(Range.prototype, "getBoundingClientRect");
  for (const name of Object.keys(geometry)) {
    const original = originalElement[name];

    if (original) Object.defineProperty(Element.prototype, name, original);
  }
});

const toolbar = () => document.querySelector('[aria-label="Actions for the selected words"]');

const clipboardOf = () => {
  const writes: FakeClipboardItem[] = [];
  const write = vi.fn((items: ClipboardItems) => {
    const [item] = items;

    if (item) writes.push(item as unknown as FakeClipboardItem);
    return Promise.resolve();
  });

  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { write },
  });
  vi.stubGlobal("ClipboardItem", FakeClipboardItem);

  return { writes, write };
};

describe("recap transcript quotes", () => {
  it("renders every line as a plain segment with no reactions on it", async () => {
    render(RecapTranscriptQuotesPlayground);

    await waitFor(() =>
      expect(document.querySelectorAll("[data-seg]")).toHaveLength(
        recapTranscriptFixture.segments.length,
      ),
    );
    expect(document.querySelector("[data-anchor-kind]")).toBeNull();
  });

  it("offers Reply with this and Copy as quote inside one line, and no React", async () => {
    render(RecapTranscriptQuotesPlayground, {
      select: "segment",
      pinnedTranscriptVersion: 3,
    });

    await waitFor(() => expect(toolbar()).not.toBeNull());
    expect(screen.getByRole("button", { name: "Reply with this" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Copy as quote" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /react/i })).toBeNull();
  });

  it("keeps historical transcript copy plain and linked to its version", async () => {
    const { writes, write } = clipboardOf();

    render(RecapTranscriptQuotesPlayground, {
      select: "segment",
      pinnedTranscriptVersion: 2,
    });

    await waitFor(() => expect(toolbar()).not.toBeNull());
    expect(screen.queryByRole("button", { name: "Reply with this" })).toBeNull();
    await fireEvent.click(screen.getByRole("button", { name: "Copy as quote" }));

    await waitFor(() => expect(write).toHaveBeenCalledOnce());
    const [payload] = writes;
    const html = await readBlob(payload?.data["text/html"]);
    const text = await readBlob(payload?.data["text/plain"]);

    expect(html).not.toContain("data-rei-call-clip");
    expect(html).toContain("transcriptVersion=2");
    expect(text).toContain("add telemetry");
    expect(text).toContain("transcriptVersion=2");
  });

  it("uses the historical text and versioned link for native copy", async () => {
    render(RecapTranscriptQuotesPlayground, {
      select: "segment",
      pinnedTranscriptVersion: 2,
    });

    await waitFor(() => expect(toolbar()).not.toBeNull());
    const clipboard = { setData: vi.fn() };
    const event = new Event("copy", { bubbles: true, cancelable: true });

    Object.defineProperty(event, "clipboardData", { value: clipboard });
    screen.getByTestId("recap-transcript-copy-surface").dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
    const html = clipboard.setData.mock.calls.find(([type]) => type === "text/html")?.[1];
    const text = clipboard.setData.mock.calls.find(([type]) => type === "text/plain")?.[1];

    expect(html).not.toContain("data-rei-call-clip");
    expect(html).toContain("transcriptVersion=2");
    expect(text).toContain("add telemetry");
    expect(text).toContain("transcriptVersion=2");
  });

  it("keeps Copy as quote but offers no Reply in a read-only connected copy", async () => {
    render(RecapTranscriptQuotesPlayground, { select: "segment", readOnly: true });

    await waitFor(() => expect(toolbar()).not.toBeNull());
    expect(screen.getByRole("button", { name: "Copy as quote" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Reply with this" })).toBeNull();
  });

  it("replies with a selection across the lines of a turn", async () => {
    const onReply = vi.fn();

    render(RecapTranscriptQuotesPlayground, { select: "turn", onReply });

    await waitFor(() => expect(toolbar()).not.toBeNull());
    await fireEvent.click(screen.getByRole("button", { name: "Reply with this" }));

    expect(onReply).toHaveBeenCalledWith(
      makeCallQuoteNode({
        source: {
          kind: "call",
          id: RECAP_QUOTE_CALL_ID,
          postId: RECAP_QUOTE_POST_ID,
          fromSeq: 0,
          toSeq: 1,
          startMs: 4000,
          spokenAt: RECAP_TIMELINE_ORIGIN_MS + 4000,
        },
        turns: [
          {
            name: "Ada Lovelace",
            text: "pick a launch date for the importer. Retries are the one thing",
          },
        ],
      }),
    );
  });

  it("replies with words selected in the summary as a call summary quote", async () => {
    const onReply = vi.fn();

    render(RecapTranscriptQuotesPlayground, { select: "summary", onReply });

    await waitFor(() => expect(toolbar()).not.toBeNull());
    await fireEvent.click(screen.getByRole("button", { name: "Reply with this" }));

    expect(onReply).toHaveBeenCalledWith(
      makeCallSummaryQuoteNode({
        source: {
          kind: "callSummary",
          id: RECAP_QUOTE_CALL_ID,
          postId: RECAP_QUOTE_POST_ID,
          teamSlug: "launch",
          target: { _tag: "overview" },
        },
        lines: ["picked Thursday for the importer launch"],
      }),
    );
  });

  const stubClipboard = () => {
    const written: Array<Record<string, Blob>> = [];

    class ClipboardItemStub {
      constructor(readonly items: Record<string, Blob>) {}
    }

    vi.stubGlobal("ClipboardItem", ClipboardItemStub);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        write: ([item]: [ClipboardItemStub]) => {
          written.push(item.items);
          return Promise.resolve();
        },
        writeText: () => Promise.resolve(),
      },
    });

    return written;
  };

  const copiedRoot = async (written: Array<Record<string, Blob>>) => {
    await fireEvent.click(screen.getByRole("button", { name: "Copy as quote" }));
    await waitFor(() => expect(written).toHaveLength(1));

    const html = await readBlob(written[0]?.["text/html"]);

    return new DOMParser().parseFromString(html, "text/html").body.firstElementChild;
  };

  it("copies the selection as a call clip that pastes as a quote and reads as a link elsewhere", async () => {
    const written = stubClipboard();

    render(RecapTranscriptQuotesPlayground, { select: "segment" });

    await waitFor(() => expect(toolbar()).not.toBeNull());

    const root = await copiedRoot(written);

    expect(root?.hasAttribute("data-rei-call-clip")).toBe(true);
    expect(JSON.parse(root?.getAttribute("data-quote-source") ?? "null")).toMatchObject({
      kind: "call",
      id: RECAP_QUOTE_CALL_ID,
      fromSeq: 2,
      toSeq: 2,
    });
    expect(await readBlob(written[0]?.["text/plain"])).toBe("add telemetry this week");
  });

  it("copies summary words as a call summary quote", async () => {
    const written = stubClipboard();

    render(RecapTranscriptQuotesPlayground, { select: "summary" });

    await waitFor(() => expect(toolbar()).not.toBeNull());

    const root = await copiedRoot(written);

    expect(JSON.parse(root?.getAttribute("data-quote-source") ?? "null")).toStrictEqual({
      kind: "callSummary",
      id: RECAP_QUOTE_CALL_ID,
      postId: RECAP_QUOTE_POST_ID,
      teamSlug: "launch",
      target: { _tag: "overview" },
    });
    expect(root?.textContent).toBe("picked Thursday for the importer launch");
    expect(await readBlob(written[0]?.["text/plain"])).toBe(
      "picked Thursday for the importer launch",
    );
  });
});
