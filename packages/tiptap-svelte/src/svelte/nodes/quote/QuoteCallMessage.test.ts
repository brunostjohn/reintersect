// @vitest-environment jsdom

import type { QuoteCallMessageSource } from "@reintersect/tiptap/isomorphic";
import type { ReactiveQuery } from "#svelte/adapters/reactiveQuery.ts";
import type { CallQuoteSourceData } from "#svelte/marks/provenance/types.ts";
import { quoteSourceHash } from "@reintersect/tiptap/isomorphic";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { settledQuery } from "#svelte/adapters/reactiveQuery.ts";
import QuoteCallMessage from "./QuoteCallMessage.svelte";
import QuoteCallMessageLinked from "./QuoteCallMessageLinked.svelte";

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

const source: QuoteCallMessageSource = {
  kind: "callMessage",
  id: "message-1",
  callId: "call-1",
  postId: "post-1",
  teamSlug: "eng",
  authorName: "Grace Hopper",
  sentAt: 1_790_000_872_000,
};

const VIEWER_PATH = "/connect/conn_1/key_1/c/post-1/call/call-1";

const LOADING: ReactiveQuery<CallQuoteSourceData> = {
  current: undefined,
  status: "loading",
  stale: false,
  error: undefined,
  details: { source: "static" },
};

const slotOf = (query: ReactiveQuery<CallQuoteSourceData>) =>
  vi.fn<(args: () => QuoteCallMessageSource) => ReactiveQuery<CallQuoteSourceData>>((args) => {
    args();

    return query;
  });

const mountInto = (render: (target: HTMLElement) => ReturnType<typeof mount>) => {
  const target = document.createElement("div");
  document.body.append(target);
  mounted.push(render(target));
  flushSync();

  return target;
};

describe("QuoteCallMessage", () => {
  it("links to the href it is given, naming the author and the time", () => {
    const href = quoteSourceHash(source);
    const link = mountInto((target) =>
      mount(QuoteCallMessage, { target, props: { source, href } }),
    ).querySelector("a.rei-quote-source");

    expect(link?.getAttribute("href")).toBe(href);
    expect(link?.getAttribute("aria-label")).toContain("Grace Hopper");
  });

  it("stays unlinked without an href, as for guests and the editor", () => {
    const target = mountInto((into) =>
      mount(QuoteCallMessage, { target: into, props: { source } }),
    );

    expect(target.querySelector("a")).toBeNull();
    expect(target.textContent).toContain("Grace Hopper");
  });
});

describe("QuoteCallMessageLinked", () => {
  it("asks the adapter about the quoted message and links where it points", () => {
    const slot = slotOf(settledQuery({ href: VIEWER_PATH }));
    const target = mountInto((into) =>
      mount(QuoteCallMessageLinked, {
        target: into,
        props: { source, useCallMessageSource: slot },
      }),
    );

    expect(slot.mock.calls[0]?.[0]()).toEqual(source);
    expect(target.querySelector("a.rei-quote-source")?.getAttribute("href")).toBe(VIEWER_PATH);
  });

  it.each([
    ["while the call loads", LOADING],
    ["when the adapter has nowhere to send the reader", settledQuery({ href: undefined })],
    ["when the call isn't shared", settledQuery<CallQuoteSourceData>(undefined)],
  ])("stays unlinked %s", (_label, query) => {
    const target = mountInto((into) =>
      mount(QuoteCallMessageLinked, {
        target: into,
        props: { source, useCallMessageSource: slotOf(query) },
      }),
    );

    expect(target.querySelector("a")).toBeNull();
    expect(target.textContent).toContain("Grace Hopper");
  });
});
