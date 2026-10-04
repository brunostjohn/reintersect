// @vitest-environment jsdom

import type { CitationDataAdapter, CitationSourceData } from "#svelte/marks/provenance/types.ts";
import { m } from "@reintersect/copy/messages";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { settledQuery } from "#svelte/adapters/reactiveQuery.ts";
import QuoteNode from "./QuoteNode.svelte";

const uiStubs = vi.hoisted(() => {
  const create = async () => ({
    cn: (...classes: unknown[]) => classes.filter(Boolean).join(" "),
    FacehashAvatar: (await import("#svelte/nodes/mention/cards/FacehashAvatarStub.test.svelte"))
      .default,
    ReintersectMarkAvatar: (
      await import("#svelte/nodes/mention/cards/ReintersectMarkAvatarStub.test.svelte")
    ).default,
    Timestamp: (await import("#svelte/nodes/externalReference/Primitive.test.svelte")).default,
  });
  const cache: { stubs?: Promise<Awaited<ReturnType<typeof create>>> } = {};

  return () => (cache.stubs ??= Promise.resolve(create()));
});

vi.mock("@reintersect/ui/utils", async (importOriginal) => {
  const { cn } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), cn };
});
vi.mock("@reintersect/ui/components/FacehashAvatar", async () => ({
  default: (await uiStubs()).FacehashAvatar,
}));
vi.mock("@reintersect/ui/components/ReintersectMarkAvatar", async () => ({
  default: (await uiStubs()).ReintersectMarkAvatar,
}));
vi.mock("@reintersect/ui/components/Timestamp", async () => ({
  default: (await uiStubs()).Timestamp,
}));
vi.mock(
  "./QuoteVideo.svelte",
  () => import("#svelte/nodes/externalReference/Primitive.test.svelte"),
);
vi.mock("$app/navigation", () => ({ goto: vi.fn() }));
vi.mock("@sentry/svelte", () => ({ captureException: vi.fn() }));

const QUOTED_TEXT = "Ship the reply composer on Friday";
const ATTRS = {
  source: { kind: "reply", id: "reply-1" },
  anchor: { exact: QUOTED_TEXT, prefix: "", suffix: " once QA signs off.", start: 0 },
};
const REPLY_HREF = "/circles/eng/conversation/post-1?reply=reply-1";

const cited: CitationSourceData = {
  href: REPLY_HREF,
  message: {
    authorId: "member-ada",
    author: {
      id: "member-ada",
      kind: "member",
      name: "Ada Lovelace",
      imageUrl: "https://cdn.test/ada.png",
    },
    content: {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: `${QUOTED_TEXT} once QA` }] }],
    },
    createdAt: 1_758_000_000_000,
    editedAt: null,
  },
};

const mounted: Array<ReturnType<typeof mount>> = [];

const render = (data?: CitationDataAdapter) => {
  const target = document.createElement("div");
  document.body.append(target);
  mounted.push(
    mount(QuoteNode, {
      target,
      props: { attrs: ATTRS },
      context: new Map<unknown, unknown>(
        data ? [[Symbol.for("@reintersect/tiptap/citation-data-adapter"), data]] : [],
      ),
    }),
  );
  flushSync();

  return target;
};

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
});

describe("QuoteNode citation data adapter", () => {
  it("renders the quoted author and source link from a static adapter without any Zero provider", () => {
    const target = render({ useCitationSource: () => settledQuery(cited) });

    expect(target.querySelector(".rei-quote-author")?.textContent).toBe("Ada Lovelace");
    expect(target.querySelector("img")?.getAttribute("src")).toBe("https://cdn.test/ada.png");
    expect([...target.querySelectorAll("a")].map((anchor) => anchor.getAttribute("href"))).toEqual([
      REPLY_HREF,
    ]);
  });

  it("says the source is unavailable once the adapter settles on nothing", () => {
    const target = render({ useCitationSource: () => settledQuery() });

    expect(target.textContent).toContain(m.editor_quote_source_unavailable());
  });

  it("falls back to the static quote when no adapter is provided", () => {
    const target = render();

    expect(target.querySelector(".rei-quote-author")).toBeNull();
    expect(target.querySelector("img")).toBeNull();
  });
});
