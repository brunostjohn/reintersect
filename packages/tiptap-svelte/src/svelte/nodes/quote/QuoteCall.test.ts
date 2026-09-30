// @vitest-environment jsdom

import type { QuoteCallSource } from "@reintersect/tiptap/isomorphic";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import QuoteCall from "./QuoteCall.svelte";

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

const source: QuoteCallSource = {
  kind: "call",
  id: "call-1",
  postId: "post-1",
  fromSeq: 12,
  toSeq: 14,
  startMs: 872_000,
  spokenAt: 1_790_000_872_000,
};

const answer = (current: unknown, notFound: boolean) =>
  readQuery.mockImplementation((getQuery) => {
    getQuery();

    return { current, error: undefined, notFound };
  });

const render = (linked: boolean, quoted = source) => {
  const target = document.createElement("div");
  document.body.append(target);
  mounted.push(mount(QuoteCall, { target, props: { source: quoted, linked } }));
  flushSync();

  return target;
};

describe("QuoteCall", () => {
  it("links a member to the recap transcript at the quoted turn", () => {
    answer({ id: "call-1", postId: "post-1", team: { slug: "eng" } }, false);

    const link = render(true).querySelector("a.rei-quote-source");

    expect(link?.getAttribute("href")).toBe(
      "/circles/eng/conversation/post-1/call/call-1/summary?source=citation&segment=12",
    );
    expect(link?.textContent).toContain("14:32");
  });

  it("renders no link while the call is loading or when the member cannot read it", () => {
    answer(undefined, false);
    const loading = render(true);

    answer(undefined, true);
    const hidden = render(true);

    for (const target of [loading, hidden]) {
      expect(target.querySelector("a")).toBeNull();
      expect(target.querySelector(".rei-quote-source")?.textContent).toContain("14:32");
    }
  });

  it("never reads Zero when unlinked, as for guests and the editor", () => {
    const target = render(false);

    expect(readQuery).not.toHaveBeenCalled();
    expect(target.querySelector("a")).toBeNull();
    expect(target.querySelector(".rei-quote-source")?.textContent).toContain("14:32");
  });

  it("shows the moment from the call start when the clock time is unknown", () => {
    answer({ id: "call-1", postId: "post-1", team: { slug: "eng" } }, false);

    const link = render(true, { ...source, spokenAt: null }).querySelector("a.rei-quote-source");

    expect(link?.getAttribute("href")).toBe(
      "/circles/eng/conversation/post-1/call/call-1/summary?source=citation&segment=12",
    );
    expect(link?.textContent).toContain("Call · 14:32");
  });
});
