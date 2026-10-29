// @vitest-environment jsdom

import type { ReactiveQuery, ReactiveQueryStatus } from "#svelte/adapters/reactiveQuery.ts";
import type {
  CitationDataAdapter,
  CitationSourceData,
  CitedMessageData,
} from "#svelte/marks/provenance/types.ts";
import { m } from "@reintersect/copy/messages";
import { quoteSourceHash } from "@reintersect/tiptap/isomorphic";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { settledQuery } from "#svelte/adapters/reactiveQuery.ts";
import { mentionDataContext, mentionDataStub } from "#svelte/nodes/mention/mentionDataFixtures.ts";
import QuoteInteractive from "./QuoteInteractive.svelte";
import QuoteNode from "./QuoteNode.svelte";

const uiStubs = vi.hoisted(() => {
  const create = async () => ({
    cn: (...classes: unknown[]) => classes.filter(Boolean).join(" "),
    FacehashAvatar: (await import("#svelte/nodes/mention/cards/FacehashAvatarStub.test.svelte"))
      .default,
    ReintersectMarkAvatar: (
      await import("#svelte/nodes/mention/cards/ReintersectMarkAvatarStub.test.svelte")
    ).default,
    Skeleton: (await import("#svelte/nodes/quote/SkeletonStub.test.svelte")).default,
    Timestamp: (await import("#svelte/nodes/externalReference/Primitive.test.svelte")).default,
    useIsPhone: () => ({ current: false }),
  });
  const cache: { stubs?: Promise<Awaited<ReturnType<typeof create>>> } = {};

  return () => (cache.stubs ??= Promise.resolve(create()));
});

vi.mock("@reintersect/ui/utils", async (importOriginal) => {
  const { cn } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), cn };
});
vi.mock("@reintersect/ui/isMobile", async (importOriginal) => {
  const { useIsPhone } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), useIsPhone };
});
vi.mock("@reintersect/ui/components/FacehashAvatar", async () => ({
  default: (await uiStubs()).FacehashAvatar,
}));
vi.mock("@reintersect/ui/components/ReintersectMarkAvatar", async () => ({
  default: (await uiStubs()).ReintersectMarkAvatar,
}));
vi.mock("@reintersect/ui/components/Skeleton", async () => ({
  default: (await uiStubs()).Skeleton,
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
const ANCHOR = { exact: QUOTED_TEXT, prefix: "", suffix: " once QA signs off.", start: 0 };
const REPLY_HREF = "/circles/eng/conversation/post-1?reply=reply-1";
const SOURCE = { kind: "reply", id: "reply-1" } as const;
const CITATION_DATA_ADAPTER_KEY = Symbol.for("@reintersect/tiptap/citation-data-adapter");
const RICH_CONTENT_INTERACTIVE_KEY = Symbol.for("@reintersect/tiptap/rich-content-interactive");

const agentReply: CitedMessageData = {
  authorId: "reintersect",
  author: {
    id: "reintersect",
    kind: "agent",
    name: m.common_labels_reintersect(),
    imageUrl: undefined,
  },
  content: {
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text: `${QUOTED_TEXT} once QA` }] }],
  },
  createdAt: 1_758_000_000_000,
  editedAt: null,
};
const memberReply: CitedMessageData = {
  ...agentReply,
  authorId: "member-1",
  author: {
    id: "member-1",
    kind: "member",
    name: "Ada Lovelace",
    imageUrl: "original-avatar",
    imageSrcset: "small-avatar 1x",
  },
};

const mounted: Array<ReturnType<typeof mount>> = [];

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
});

const pendingQuery = (
  status: ReactiveQueryStatus,
  current?: CitationSourceData,
): ReactiveQuery<CitationSourceData> => ({
  current,
  status,
  stale: false,
  error: status === "error" ? new Error("Query failed") : undefined,
  details: { source: "static" },
});

const citationData = (query: ReactiveQuery<CitationSourceData>): CitationDataAdapter => ({
  useCitationSource: () => query,
});

const render = (query: ReactiveQuery<CitationSourceData>) => {
  const target = document.createElement("div");
  document.body.append(target);
  mounted.push(
    mount(QuoteInteractive, {
      target,
      props: { data: citationData(query), source: SOURCE, anchor: ANCHOR },
    }),
  );
  flushSync();

  return target;
};

describe("QuoteInteractive with an agent author", () => {
  it("names the agent in plain text with its mark and no link", () => {
    const target = render(settledQuery({ href: undefined, message: agentReply }));

    expect(target.querySelector(".rei-quote-author")?.textContent).toBe(
      m.common_labels_reintersect(),
    );
    expect(target.querySelector('[data-testid="reintersect-mark-avatar"]')).not.toBeNull();
    expect(target.querySelector('[data-testid="facehash"]')).toBeNull();
    expect(target.querySelector("a")).toBeNull();
  });

  it("links only to the quoted reply, never to a profile", () => {
    const hrefs = [
      ...render(settledQuery({ href: REPLY_HREF, message: agentReply })).querySelectorAll("a"),
    ].map((anchor) => anchor.getAttribute("href"));

    expect(hrefs).toEqual([REPLY_HREF]);
  });
});

it("reads and displays the quote author while the row is static", () => {
  const target = document.createElement("div");
  document.body.append(target);
  mounted.push(
    mount(QuoteNode, {
      target,
      props: { attrs: { source: SOURCE, anchor: ANCHOR } },
      context: new Map<unknown, unknown>([
        [
          CITATION_DATA_ADAPTER_KEY,
          citationData(settledQuery({ href: REPLY_HREF, message: memberReply })),
        ],
        [RICH_CONTENT_INTERACTIVE_KEY, { current: false }],
      ]),
    }),
  );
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
  const target = render(pendingQuery("loading"));

  expect(target.querySelector('[data-testid="skeleton"]')).not.toBeNull();
  expect(target.querySelector(".rei-quote-avatar")?.classList.contains("invisible")).toBe(true);
  expect(target.querySelector(".rei-quote-note")).toBeNull();
});

it("waits for an unresolved author relation in a cached quote row", () => {
  const target = render(
    pendingQuery("incomplete", {
      href: undefined,
      message: {
        ...memberReply,
        author: { id: "member-1", kind: "member", name: undefined, imageUrl: undefined },
      },
    }),
  );

  expect(target.querySelector(".rei-quote-author")).toBeNull();
  expect(target.querySelector('[data-testid="skeleton"]')).not.toBeNull();
  expect(target.querySelector(".rei-quote-avatar")?.classList.contains("invisible")).toBe(true);
});

it("shows a load error when a partial cached quote fails to finish", () => {
  const target = render(
    pendingQuery("error", { href: undefined, message: { ...memberReply, author: undefined } }),
  );

  expect(target.querySelector(".rei-quote-author")).toBeNull();
  expect(target.querySelector(".rei-quote-note")?.textContent).toBe(
    m.editor_quote_source_load_failed(),
  );
});

describe("QuoteInteractive author card", () => {
  const renderWithMentions = (message: CitedMessageData, interactive = true) => {
    const target = document.createElement("div");
    document.body.append(target);
    mounted.push(
      mount(QuoteInteractive, {
        target,
        props: {
          data: citationData(settledQuery({ href: REPLY_HREF, message })),
          source: SOURCE,
          anchor: ANCHOR,
          interactive,
        },
        context: mentionDataContext(mentionDataStub()),
      }),
    );
    flushSync();

    return target;
  };

  it("wraps a member author's face and name in their person card trigger", () => {
    const trigger = renderWithMentions(memberReply).querySelector<HTMLElement>(
      '[data-quote-author-card="member-1"]',
    );

    expect(trigger?.querySelector(".rei-quote-avatar")).not.toBeNull();
    expect(trigger?.querySelector(".rei-quote-author")?.textContent).toBe("Ada Lovelace");
    expect(trigger?.getAttribute("role")).toBeNull();
    expect(trigger?.closest("a.rei-quote-source")?.getAttribute("href")).toBe(REPLY_HREF);
  });

  it("keeps an agent author plain", () => {
    const target = renderWithMentions(agentReply);

    expect(target.querySelector("[data-quote-author-card]")).toBeNull();
    expect(target.querySelector(".rei-quote-author")?.textContent).toBe(
      m.common_labels_reintersect(),
    );
  });

  it("keeps the author plain when the quote isn't interactive", () => {
    const target = renderWithMentions(memberReply, false);

    expect(target.querySelector("[data-quote-author-card]")).toBeNull();
    expect(target.querySelector(".rei-quote-author")?.textContent).toBe("Ada Lovelace");
  });

  it("keeps the author plain without person data", () => {
    const target = render(settledQuery({ href: REPLY_HREF, message: memberReply }));

    expect(target.querySelector("[data-quote-author-card]")).toBeNull();
    expect(target.querySelector(".rei-quote-author")?.textContent).toBe("Ada Lovelace");
  });
});

it("shows a load error instead of source unavailable when the lookup fails", () => {
  const target = render(pendingQuery("error"));

  expect(target.querySelector('[data-testid="skeleton"]')).toBeNull();
  expect(target.querySelector(".rei-quote-note")?.textContent).toBe(
    m.editor_quote_source_load_failed(),
  );
});
