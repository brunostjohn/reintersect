// @vitest-environment jsdom

import type { QuoteCallSource } from "@reintersect/tiptap/isomorphic";
import type { ReactiveQuery } from "#svelte/adapters/reactiveQuery.ts";
import type { CallQuoteSourceData, CitationDataAdapter } from "#svelte/marks/provenance/types.ts";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { settledQuery } from "#svelte/adapters/reactiveQuery.ts";
import QuoteCall from "./QuoteCall.svelte";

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

const source: QuoteCallSource = {
  kind: "call",
  id: "call-1",
  postId: "post-1",
  fromSeq: 12,
  toSeq: 14,
  startMs: 872_000,
  spokenAt: 1_790_000_872_000,
};

const RECAP_HREF =
  "/circles/eng/conversation/post-1/call/call-1/summary?source=citation&segment=12";

const LOADING: ReactiveQuery<CallQuoteSourceData> = {
  current: undefined,
  status: "loading",
  stale: false,
  error: undefined,
  details: { source: "static" },
};

const citationData = (query: ReactiveQuery<CallQuoteSourceData>) => {
  const read = vi.fn<(args: () => QuoteCallSource) => ReactiveQuery<CallQuoteSourceData>>(
    (args) => {
      args();

      return query;
    },
  );
  const data: CitationDataAdapter = {
    useCitationSource: () => settledQuery(),
    useCallQuoteSource: read,
  };

  return { data, read };
};

const render = (data?: CitationDataAdapter, quoted = source) => {
  const target = document.createElement("div");
  document.body.append(target);
  mounted.push(mount(QuoteCall, { target, props: { source: quoted, data } }));
  flushSync();

  return target;
};

describe("QuoteCall", () => {
  it("links a member to the recap transcript at the href the adapter resolves", () => {
    const { data, read } = citationData(settledQuery({ href: RECAP_HREF }));

    const link = render(data).querySelector("a.rei-quote-source");

    expect(read.mock.calls[0]?.[0]()).toEqual(source);
    expect(link?.getAttribute("href")).toBe(RECAP_HREF);
    expect(link?.textContent).toContain("14:32");
  });

  it("renders no link while the call is loading or when the member cannot read it", () => {
    const loading = render(citationData(LOADING).data);
    const hidden = render(citationData(settledQuery()).data);

    for (const target of [loading, hidden]) {
      expect(target.querySelector("a")).toBeNull();
      expect(target.querySelector(".rei-quote-source")?.textContent).toContain("14:32");
    }
  });

  it("reads nothing without the adapter's call slot, as for guests and the editor", () => {
    const withoutSlot: CitationDataAdapter = { useCitationSource: () => settledQuery() };

    for (const target of [render(), render(withoutSlot)]) {
      expect(target.querySelector("a")).toBeNull();
      expect(target.querySelector(".rei-quote-source")?.textContent).toContain("14:32");
    }
  });

  it("shows the moment from the call start when the clock time is unknown", () => {
    const { data } = citationData(settledQuery({ href: RECAP_HREF }));

    const link = render(data, { ...source, spokenAt: null }).querySelector("a.rei-quote-source");

    expect(link?.getAttribute("href")).toBe(RECAP_HREF);
    expect(link?.textContent).toContain("Call · 14:32");
  });
});
