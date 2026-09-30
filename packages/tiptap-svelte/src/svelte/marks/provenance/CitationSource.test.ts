// @vitest-environment jsdom

import { m } from "@reintersect/copy/messages";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import CitationSource from "./CitationSource.svelte";

const { citation } = vi.hoisted(() => ({
  citation:
    vi.fn<
      () => {
        href: string | undefined;
        source: unknown;
        complete?: boolean;
        loading?: boolean;
        error?: unknown;
      }
    >(),
}));

vi.mock("#svelte/marks/provenance/useCitationSource.svelte.ts", () => ({
  useCitationSource: () => ({
    get current() {
      return {
        complete: true,
        ...citation(),
        contentType: "comments",
        label: null,
        navigationLabel: "Open reply",
      };
    },
  }),
}));
vi.mock("#svelte/editor/extensions.ts", async () => {
  const { StarterKit } = await import("@tiptap/starter-kit");

  return { getSvelteExtensions: () => [StarterKit] };
});
vi.mock("#svelte/nodes/mention/searchContext.ts", () => ({
  useMentionAdapter: () => ({ imageResolver: () => undefined }),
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
  Skeleton: (await import("#svelte/nodes/externalReference/Primitive.test.svelte")).default,
  Timestamp: (await import("#svelte/nodes/externalReference/Primitive.test.svelte")).default,
  useIsPhone: () => ({ current: false }),
}));
vi.mock("$app/navigation", () => ({ goto: vi.fn() }));
vi.mock("@sentry/svelte", () => ({ captureException: vi.fn() }));

const QUOTE = "Ship the reply composer on Friday";
const REPLY_HREF = "/circles/eng/conversation/post-1?reply=reply-1";

const agentReply = {
  authorId: "reintersect",
  author: { id: "reintersect", kind: "agent" as const, member: null },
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
  citation.mockReset();
});

const render = (quote: string | null = QUOTE) => {
  const target = document.createElement("div");
  document.body.append(target);
  mounted.push(
    mount(CitationSource, {
      target,
      props: { kind: "reply", ref: "reply-1", quote, onNavigate: () => undefined },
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
    citation.mockReturnValue({ href: undefined, source: agentReply });

    const target = render();

    expect(nameElement(target)).toBeDefined();
    expect(nameElement(target)?.closest("a")).toBeNull();
    expect(target.querySelector('[data-testid="reintersect-mark-avatar"]')).not.toBeNull();
    expect(target.querySelector('[data-testid="facehash"]')).toBeNull();
    expect(target.querySelector("a")).toBeNull();
  });

  it("links only to the cited reply, never to a profile", () => {
    citation.mockReturnValue({ href: REPLY_HREF, source: agentReply });

    const target = render();
    const hrefs = [...target.querySelectorAll("a")].map((anchor) => anchor.getAttribute("href"));

    expect(nameElement(target)?.closest("a")).toBeNull();
    expect(hrefs).toEqual([REPLY_HREF]);
  });
});

describe("shared citation excerpt", () => {
  it("highlights the quoted reply and keeps surrounding text dimmed", () => {
    citation.mockReturnValue({ href: REPLY_HREF, source: agentReply });
    const target = render("ship the reply composer\non Friday");
    expect(target.querySelector("mark")?.textContent).toBe(QUOTE);
    expect(target.querySelector("mark")?.parentElement?.textContent).toBe(`${QUOTE} once QA`);
  });

  it.each([null, "Missing quote"])("keeps the full reply visible for %s", (quote) => {
    citation.mockReturnValue({ href: REPLY_HREF, source: agentReply });
    const target = render(quote);
    expect(target.querySelector("mark")).toBeNull();
    expect(target.querySelector("p")?.textContent).toBe(`${QUOTE} once QA`);
  });

  it("keeps the unavailable state when the source is absent", () => {
    citation.mockReturnValue({ href: undefined, source: null });
    const target = render();
    expect(target.textContent).toContain(m.editor_provenance_message_unavailable());
    expect(target.querySelector("mark")).toBeNull();
  });
});

describe("citation source readiness", () => {
  it("keeps a pending source in its loading state", () => {
    citation.mockReturnValue({ href: undefined, source: null, complete: false, loading: true });
    const target = render();
    expect(target.querySelector('[aria-busy="true"]')).not.toBeNull();
    expect(target.textContent).not.toContain(m.editor_provenance_message_unavailable());
    expect(target.textContent).not.toContain(m.editor_provenance_unknown_author());
  });

  it("distinguishes a query failure from a missing source", () => {
    citation.mockReturnValue({
      href: undefined,
      source: null,
      complete: false,
      error: new Error("Failed"),
    });
    const target = render();
    expect(target.querySelector('[role="alert"]')?.textContent).toContain(
      m.editor_provenance_load_failed(),
    );
    expect(target.textContent).not.toContain(m.editor_provenance_message_unavailable());
  });

  it("distinguishes a source without text from a missing source", () => {
    citation.mockReturnValue({ href: REPLY_HREF, source: { ...agentReply, content: null } });
    const target = render();
    expect(target.textContent).toContain(m.editor_provenance_message_empty());
    expect(target.textContent).not.toContain(m.editor_provenance_message_unavailable());
  });
});
