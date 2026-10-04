// @vitest-environment jsdom

import type { QuoteCallSummarySource } from "@reintersect/tiptap/isomorphic";
import type { ReactiveQuery } from "#svelte/adapters/reactiveQuery.ts";
import type { CallSummarySourceData } from "#svelte/marks/provenance/types.ts";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { settledQuery } from "#svelte/adapters/reactiveQuery.ts";
import QuoteCallSummary from "./QuoteCallSummary.svelte";

const uiStubs = vi.hoisted(() => {
  const create = async () => ({
    Timestamp: (await import("#svelte/nodes/mention/BlobatarAvatarStub.test.svelte")).default,
  });
  const cache: { stubs?: Promise<Awaited<ReturnType<typeof create>>> } = {};

  return () => (cache.stubs ??= Promise.resolve(create()));
});

vi.mock("@reintersect/ui/components/Timestamp", async () => ({
  default: (await uiStubs()).Timestamp,
}));

const mounted: Array<ReturnType<typeof mount>> = [];

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
});

const source: QuoteCallSummarySource = {
  kind: "callSummary",
  id: "call-1",
  postId: "post-1",
  teamSlug: "eng",
  target: { _tag: "item", topic: 0, item: 1 },
};

const LINE = "Northwind holds $18 a seat if the pilot starts in October.";

const HREF = "/circles/eng/conversation/post-1/call/call-1/summary?item=item%3A0.1";

const LOADING: ReactiveQuery<CallSummarySourceData> = {
  current: undefined,
  status: "loading",
  stale: false,
  error: undefined,
  details: { source: "static" },
};

const callData = (text: string): CallSummarySourceData => ({
  title: "Pricing review",
  summary: { headline: "Pricing held", topics: [{ items: [{ text }] }] },
  href: HREF,
});

const slotOf = (query: ReactiveQuery<CallSummarySourceData>) =>
  vi.fn<(args: () => QuoteCallSummarySource) => ReactiveQuery<CallSummarySourceData>>((args) => {
    args();

    return query;
  });

const render = (useCallSummarySource?: ReturnType<typeof slotOf>) => {
  const target = document.createElement("div");
  document.body.append(target);
  mounted.push(
    mount(QuoteCallSummary, { target, props: { source, useCallSummarySource, lines: [LINE] } }),
  );
  flushSync();

  return target;
};

describe("QuoteCallSummary", () => {
  it("names the call and links a member to the quoted summary item", () => {
    const slot = slotOf(settledQuery(callData(LINE)));

    const link = render(slot).querySelector("a.rei-quote-source");

    expect(slot.mock.calls[0]?.[0]()).toEqual(source);
    expect(link?.getAttribute("href")).toBe(HREF);
    expect(link?.getAttribute("aria-label")).toBe("Open this in the call summary");
    expect(link?.textContent).toContain("Call summary · Pricing review");
    expect(link?.textContent).not.toContain("Summary updated since quoted");
  });

  it("links where the adapter points, for a reader outside the workspace", () => {
    const viewerPath = "/connect/conn_1/key_1/c/post-1/call/call-1";
    const link = render(
      slotOf(settledQuery({ ...callData(LINE), href: viewerPath })),
    ).querySelector("a.rei-quote-source");

    expect(link?.getAttribute("href")).toBe(viewerPath);
    expect(link?.textContent).toContain("Call summary · Pricing review");
  });

  it("stays unlinked when the adapter has nowhere to send the reader", () => {
    const target = render(slotOf(settledQuery({ ...callData(LINE), href: null })));

    expect(target.querySelector("a")).toBeNull();
    expect(target.querySelector(".rei-quote-author")?.textContent).toBe(
      "Call summary · Pricing review",
    );
  });

  it("says the summary changed once the quoted words are gone from it", () => {
    const slot = slotOf(settledQuery(callData("Northwind holds $20 a seat from January.")));

    expect(render(slot).textContent).toContain("Summary updated since quoted");
  });

  it("links nowhere until the adapter names where the summary lives", () => {
    const loading = render(slotOf(LOADING));
    const hidden = render(slotOf(settledQuery<CallSummarySourceData>(undefined)));

    expect(loading.querySelector("a")).toBeNull();
    expect(hidden.querySelector("a")).toBeNull();
  });

  it("says only Call summary while the call loads, for an untitled call or without access", () => {
    const loading = render(slotOf(LOADING));
    const untitled = render(slotOf(settledQuery({ ...callData(LINE), title: undefined })));
    const hidden = render(slotOf(settledQuery<CallSummarySourceData>(undefined)));

    for (const target of [loading, untitled, hidden]) {
      expect(target.querySelector(".rei-quote-author")?.textContent).toBe("Call summary");
      expect(target.textContent).not.toContain("Summary updated since quoted");
    }
  });

  it("reads nothing without the adapter's summary slot, as for guests and the editor", () => {
    const target = render();

    expect(target.querySelector("a")).toBeNull();
    expect(target.querySelector(".rei-quote-author")?.textContent).toBe("Call summary");
  });
});
