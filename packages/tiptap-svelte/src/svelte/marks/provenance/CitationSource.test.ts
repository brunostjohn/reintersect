// @vitest-environment jsdom

import type { ReactiveQuery, ReactiveQueryStatus } from "#svelte/adapters/reactiveQuery.ts";
import type { CitationSourceData, CitedMessageData } from "#svelte/marks/provenance/types.ts";
import { m } from "@reintersect/copy/messages";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { settledQuery } from "#svelte/adapters/reactiveQuery.ts";
import CitationSource from "./CitationSource.svelte";

vi.mock("#svelte/readOnlyPresets/presets.ts", async () => {
  const { StarterKit } = await import("@tiptap/starter-kit");

  return { getReadOnlyPresetExtensions: () => [StarterKit] };
});
const uiStubs = vi.hoisted(() => {
  const create = async () => ({
    cn: (...classes: unknown[]) => classes.filter(Boolean).join(" "),
    FacehashAvatar: (await import("#svelte/nodes/mention/cards/FacehashAvatarStub.test.svelte"))
      .default,
    ReintersectMarkAvatar: (
      await import("#svelte/nodes/mention/cards/ReintersectMarkAvatarStub.test.svelte")
    ).default,
    Skeleton: (await import("#svelte/nodes/externalReference/Primitive.test.svelte")).default,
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
vi.mock("$app/navigation", () => ({ goto: vi.fn() }));
vi.mock("@sentry/svelte", () => ({ captureException: vi.fn() }));

const QUOTE = "Ship the reply composer on Friday";
const REPLY_HREF = "/circles/eng/conversation/post-1?reply=reply-1";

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
    content: [{ type: "paragraph", content: [{ type: "text", text: `${QUOTE} once QA` }] }],
  },
  createdAt: 1_758_000_000_000,
  editedAt: null,
};

const mounted: Array<ReturnType<typeof mount>> = [];

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
});

const pendingQuery = (
  status: ReactiveQueryStatus,
  error?: unknown,
): ReactiveQuery<CitationSourceData> => ({
  current: undefined,
  status,
  stale: false,
  error,
  details: { source: "static" },
});

const render = (query: ReactiveQuery<CitationSourceData>, quote: string | null = QUOTE) => {
  const target = document.createElement("div");
  document.body.append(target);
  mounted.push(
    mount(CitationSource, {
      target,
      props: {
        data: { useCitationSource: () => query },
        kind: "reply",
        ref: "reply-1",
        quote,
        onNavigate: () => undefined,
      },
    }),
  );
  flushSync();

  return target;
};

const nameElement = (target: HTMLElement) =>
  [...target.querySelectorAll("span")].find(
    (element) => element.textContent === m.common_labels_reintersect(),
  );

describe("CitationSource with an agent author", () => {
  it("names the agent in plain text with its mark and no link", () => {
    const target = render(settledQuery({ href: undefined, message: agentReply }));

    expect(nameElement(target)).toBeDefined();
    expect(nameElement(target)?.closest("a")).toBeNull();
    expect(target.querySelector('[data-testid="reintersect-mark-avatar"]')).not.toBeNull();
    expect(target.querySelector('[data-testid="facehash"]')).toBeNull();
    expect(target.querySelector("a")).toBeNull();
  });

  it("links only to the cited reply, never to a profile", () => {
    const target = render(settledQuery({ href: REPLY_HREF, message: agentReply }));
    const hrefs = [...target.querySelectorAll("a")].map((anchor) => anchor.getAttribute("href"));

    expect(nameElement(target)?.closest("a")).toBeNull();
    expect(hrefs).toEqual([REPLY_HREF]);
  });
});

describe("shared citation excerpt", () => {
  it("highlights the quoted reply and keeps surrounding text dimmed", () => {
    const target = render(
      settledQuery({ href: REPLY_HREF, message: agentReply }),
      "ship the reply composer\non Friday",
    );
    expect(target.querySelector("mark")?.textContent).toBe(QUOTE);
    expect(target.querySelector("mark")?.parentElement?.textContent).toBe(`${QUOTE} once QA`);
  });

  it.each([null, "Missing quote"])("keeps the full reply visible for %s", (quote) => {
    const target = render(settledQuery({ href: REPLY_HREF, message: agentReply }), quote);
    expect(target.querySelector("mark")).toBeNull();
    expect(target.querySelector("p")?.textContent).toBe(`${QUOTE} once QA`);
  });

  it("keeps the unavailable state when the source is absent", () => {
    const target = render(settledQuery({ href: undefined, message: null }));
    expect(target.textContent).toContain(m.editor_provenance_message_unavailable());
    expect(target.querySelector("mark")).toBeNull();
  });
});

describe("citation source readiness", () => {
  it("keeps a pending source in its loading state", () => {
    const target = render(pendingQuery("loading"));
    expect(target.querySelector('[aria-busy="true"]')).not.toBeNull();
    expect(target.textContent).not.toContain(m.editor_provenance_message_unavailable());
    expect(target.textContent).not.toContain(m.editor_provenance_unknown_author());
  });

  it("distinguishes a query failure from a missing source", () => {
    const target = render(pendingQuery("error", new Error("Failed")));
    expect(target.querySelector('[role="alert"]')?.textContent).toContain(
      m.editor_provenance_load_failed(),
    );
    expect(target.textContent).not.toContain(m.editor_provenance_message_unavailable());
  });

  it("distinguishes a source without text from a missing source", () => {
    const target = render(
      settledQuery({ href: REPLY_HREF, message: { ...agentReply, content: null } }),
    );
    expect(target.textContent).toContain(m.editor_provenance_message_empty());
    expect(target.textContent).not.toContain(m.editor_provenance_message_unavailable());
  });
});
