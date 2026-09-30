// @vitest-environment jsdom

import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import QuoteCallSummary from "./QuoteCallSummary.svelte";

const { readQuery } = vi.hoisted(() => ({
  readQuery:
    vi.fn<
      (getQuery: () => unknown) => {
        current: unknown;
        error: undefined;
        notFound: boolean;
      }
    >(),
}));

vi.mock("@reintersect/zero-svelte", () => ({ useZeroQuery: readQuery }));
vi.mock("@reintersect/ui", async () => ({
  Timestamp: (await import("#svelte/nodes/mention/BlobatarAvatarStub.test.svelte")).default,
}));

const mounted: Array<ReturnType<typeof mount>> = [];

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
  readQuery.mockReset();
});

const source = {
  kind: "callSummary",
  id: "call-1",
  postId: "post-1",
  teamSlug: "eng",
  target: { _tag: "item", topic: 0, item: 1 },
} as const;

const LINE = "Northwind holds $18 a seat if the pilot starts in October.";

const HREF = "/circles/eng/conversation/post-1/call/call-1/summary?item=item%3A0.1";

const callRow = (text: string) => ({
  id: "call-1",
  postId: "post-1",
  title: "Pricing review",
  summary: { headline: "Pricing held", topics: [{ items: [{ text }] }] },
  team: { slug: "eng" },
});

const answer = (current: unknown, notFound: boolean) =>
  readQuery.mockImplementation((getQuery) => {
    getQuery();

    return { current, error: undefined, notFound };
  });

const render = (linked: boolean) => {
  const target = document.createElement("div");
  document.body.append(target);
  mounted.push(mount(QuoteCallSummary, { target, props: { source, linked, lines: [LINE] } }));
  flushSync();

  return target;
};

describe("QuoteCallSummary", () => {
  it("names the call and links a member to the quoted summary item", () => {
    answer(callRow(LINE), false);

    const link = render(true).querySelector("a.rei-quote-source");

    expect(link?.getAttribute("href")).toBe(HREF);
    expect(link?.getAttribute("aria-label")).toBe("Open this in the call summary");
    expect(link?.textContent).toContain("Call summary · Pricing review");
    expect(link?.textContent).not.toContain("Summary updated since quoted");
  });

  it("says the summary changed once the quoted words are gone from it", () => {
    answer(callRow("Northwind holds $20 a seat from January."), false);

    expect(render(true).textContent).toContain("Summary updated since quoted");
  });

  it("says only Call summary while the call loads, for an untitled call or without access", () => {
    answer(undefined, false);
    const loading = render(true);

    answer({ ...callRow(LINE), title: null }, false);
    const untitled = render(true);

    answer(undefined, true);
    const hidden = render(true);

    for (const target of [loading, untitled, hidden]) {
      expect(target.querySelector(".rei-quote-author")?.textContent).toBe("Call summary");
      expect(target.textContent).not.toContain("Summary updated since quoted");
    }
  });

  it("never reads Zero when unlinked, as for guests and the editor", () => {
    const target = render(false);

    expect(readQuery).not.toHaveBeenCalled();
    expect(target.querySelector("a")).toBeNull();
    expect(target.querySelector(".rei-quote-author")?.textContent).toBe("Call summary");
  });
});
