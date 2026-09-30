// @vitest-environment jsdom

import { m } from "@reintersect/copy/messages";
import { quoteSourceHash } from "@reintersect/tiptap/isomorphic";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import QuoteInteractive from "./QuoteInteractive.svelte";
import QuoteNode from "./QuoteNode.svelte";

const { citation } = vi.hoisted(() => ({
  citation:
    vi.fn<
      () => { href: string | undefined; source: unknown; complete?: boolean; error?: boolean }
    >(),
}));

vi.mock("#svelte/marks/provenance/useCitationSource.svelte.ts", () => ({
  useCitationSource: () => ({
    get current() {
      const value = citation();

      return {
        ...value,
        complete: value.complete ?? true,
        error: value.error ?? false,
        contentType: "comments",
        label: null,
        navigationLabel: "Open reply",
      };
    },
  }),
}));
vi.mock("#svelte/nodes/mention/searchContext.ts", () => ({
  useMentionAdapter: () => ({
    imageResolver: (image: string) => image,
    imageSrcsetResolver: () => "small-avatar 1x",
  }),
}));
vi.mock("#svelte/richContentInteractive.ts", () => ({
  useRichContentInteractive: () => ({ current: false }),
}));
vi.mock("#svelte/navigation/useNavigationPrefetch.svelte.ts", () => ({
  useNavigationPrefetch: vi.fn(),
}));
vi.mock("@reintersect/ui", async () => ({
  cn: (...classes: unknown[]) => classes.filter(Boolean).join(" "),
  FacehashAvatar: (await import("#svelte/nodes/mention/cards/FacehashAvatarStub.test.svelte"))
    .default,
  ReintersectMarkAvatar: (
    await import("#svelte/nodes/mention/cards/ReintersectMarkAvatarStub.test.svelte")
  ).default,
  Skeleton: (await import("#svelte/nodes/quote/SkeletonStub.test.svelte")).default,
  Timestamp: (await import("#svelte/nodes/externalReference/Primitive.test.svelte")).default,
}));
vi.mock("$app/navigation", () => ({ goto: vi.fn() }));
vi.mock("@sentry/svelte", () => ({ captureException: vi.fn() }));

const QUOTED_TEXT = "Ship the reply composer on Friday";
const ANCHOR = { exact: QUOTED_TEXT, prefix: "", suffix: " once QA signs off.", start: 0 };
const REPLY_HREF = "/circles/eng/conversation/post-1?reply=reply-1";
const SOURCE = { kind: "reply", id: "reply-1" } as const;

const agentReply = {
  authorId: "reintersect",
  author: { id: "reintersect", kind: "agent" as const, member: null },
  content: {
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text: `${QUOTED_TEXT} once QA` }] }],
  },
  createdAt: 1_758_000_000_000,
  editedAt: null,
};
const memberReply = {
  ...agentReply,
  authorId: "member-1",
  author: {
    id: "member-1",
    kind: "member" as const,
    member: { user: { name: "Ada Lovelace", image: "original-avatar" } },
  },
};

const mounted: Array<ReturnType<typeof mount>> = [];

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
  citation.mockReset();
});

const render = () => {
  const target = document.createElement("div");
  document.body.append(target);
  mounted.push(
    mount(QuoteInteractive, {
      target,
      props: { source: { kind: "reply", id: "reply-1" }, anchor: ANCHOR },
    }),
  );
  flushSync();

  return target;
};

describe("QuoteInteractive with an agent author", () => {
  it("names the agent in plain text with its mark and no link", () => {
    citation.mockReturnValue({ href: undefined, source: agentReply });

    const target = render();

    expect(target.querySelector(".rei-quote-author")?.textContent).toBe(
      m.common_labels_reintersect(),
    );
    expect(target.querySelector('[data-testid="reintersect-mark-avatar"]')).not.toBeNull();
    expect(target.querySelector('[data-testid="facehash"]')).toBeNull();
    expect(target.querySelector("a")).toBeNull();
  });

  it("links only to the quoted reply, never to a profile", () => {
    citation.mockReturnValue({ href: REPLY_HREF, source: agentReply });

    const hrefs = [...render().querySelectorAll("a")].map((anchor) => anchor.getAttribute("href"));

    expect(hrefs).toEqual([REPLY_HREF]);
  });
});

it("reads and displays the quote author while the row is static", () => {
  citation.mockReturnValue({ href: REPLY_HREF, source: memberReply });
  const target = document.createElement("div");
  document.body.append(target);
  mounted.push(mount(QuoteNode, { target, props: { attrs: { source: SOURCE, anchor: ANCHOR } } }));
  flushSync();

  expect(target.querySelector(".rei-quote-author")?.textContent).toBe("Ada Lovelace");
  expect(target.querySelector(".rei-quote-avatar")?.classList.contains("invisible")).toBe(false);
  expect(target.querySelector(".rei-quote-source")?.getAttribute("href")).toBe(
    quoteSourceHash(SOURCE),
  );
  expect(target.querySelector(".rei-quote-avatar img")?.getAttribute("srcset")).toBe(
    "small-avatar 1x",
  );
  expect(target.querySelector(".rei-quote-avatar img")?.getAttribute("sizes")).toBe("16px");
});

it("shows a loading placeholder only while the author lookup is pending", () => {
  citation.mockReturnValue({ href: undefined, source: null, complete: false });

  const target = render();

  expect(target.querySelector('[data-testid="skeleton"]')).not.toBeNull();
  expect(target.querySelector(".rei-quote-avatar")?.classList.contains("invisible")).toBe(true);
  expect(target.querySelector(".rei-quote-note")).toBeNull();
});

it("waits for an unresolved author relation in a cached quote row", () => {
  citation.mockReturnValue({
    href: undefined,
    source: {
      ...memberReply,
      author: { ...memberReply.author, member: { user: null } },
    },
    complete: false,
  });

  const target = render();

  expect(target.querySelector(".rei-quote-author")).toBeNull();
  expect(target.querySelector('[data-testid="skeleton"]')).not.toBeNull();
  expect(target.querySelector(".rei-quote-avatar")?.classList.contains("invisible")).toBe(true);
});

it("shows a load error when a partial cached quote fails to finish", () => {
  citation.mockReturnValue({
    href: undefined,
    source: { ...memberReply, author: null },
    complete: false,
    error: true,
  });

  const target = render();

  expect(target.querySelector(".rei-quote-author")).toBeNull();
  expect(target.querySelector(".rei-quote-note")?.textContent).toBe(
    m.editor_quote_source_load_failed(),
  );
});

it("shows a load error instead of source unavailable when the lookup fails", () => {
  citation.mockReturnValue({ href: undefined, source: null, complete: false, error: true });

  const target = render();

  expect(target.querySelector('[data-testid="skeleton"]')).toBeNull();
  expect(target.querySelector(".rei-quote-note")?.textContent).toBe(
    m.editor_quote_source_load_failed(),
  );
});
