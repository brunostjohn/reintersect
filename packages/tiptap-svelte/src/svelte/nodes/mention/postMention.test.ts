// @vitest-environment jsdom

import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import PostMention from "./PostMention.svelte";

const { post, postTitle } = vi.hoisted(() => {
  const titleText =
    "A deliberately long post title that demonstrates how interactive post mentions stay compact without discarding their complete title";

  return {
    postTitle: titleText,
    post: {
      author: null,
      commentCount: 0,
      content: null,
      createdAt: null,
      reactions: [],
      team: {
        emoji: "🧭",
        name: "Product Circle",
        slug: "product",
      },
      teamId: "team-1",
      title: {
        type: "doc",
        content: [{ type: "paragraph", content: [{ type: "text", text: titleText }] }],
      },
    },
  };
});

vi.mock("#svelte/editor/extensions.ts", async () => {
  const { StarterKit } = await import("@tiptap/starter-kit");

  return { getSvelteExtensions: () => [StarterKit] };
});

vi.mock("@reintersect/zero-svelte", () => ({
  usePrefetch: vi.fn(() => ({})),
  useZeroQuery: vi.fn(() => ({ current: post, error: undefined, notFound: false })),
}));
vi.mock("@reintersect/ui", () => ({
  cn: (...values: unknown[]) => values.filter(Boolean).join(" "),
  FacehashAvatar: vi.fn(),
  Skeleton: vi.fn(),
  Tooltip: {},
  useIsPhone: () => ({ current: false }),
  useTimestamp: () => ({ time: "" }),
}));
vi.mock("$app/navigation", () => ({ goto: vi.fn() }));
vi.mock("@sentry/svelte", () => ({ captureException: vi.fn() }));
vi.mock("./MentionShell.svelte", () => import("./MentionShell.test.svelte"));
vi.mock("./searchContext", () => ({
  useMentionAdapter: () => ({ imageResolver: () => undefined }),
}));

const mounted: Array<ReturnType<typeof mount>> = [];

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
});

describe("PostMention", () => {
  it("renders the live title compactly while preserving hover and accessibility context", () => {
    const component = mount(PostMention, {
      target: document.body,
      props: {
        id: "post-1",
        label: "Original Circle > Original title",
        serializedType: "post",
        emoji: "📌",
        contextLabel: "Original Circle",
      },
    });
    mounted.push(component);
    flushSync();

    const chip = document.querySelector<HTMLElement>(".mention-chip");
    const titleElement = Array.from(chip?.querySelectorAll("span") ?? []).find(
      (element) => element.textContent === postTitle,
    );

    expect(chip?.textContent).toContain("🧭");
    expect(chip?.textContent).toContain(postTitle);
    expect(chip?.textContent).not.toContain("Product Circle");
    expect(chip?.querySelector("svg")).toBeNull();
    expect(chip?.getAttribute("href")).toBe("/circles/product/conversation/post-1");
    expect(titleElement?.className).toContain("max-w-[60ch]");
    expect(titleElement?.className).toContain("truncate");
    expect(chip?.getAttribute("aria-label")).toBe(`Post mention: Product Circle, ${postTitle}`);
    expect(chip?.dataset.text).toBe("Original Circle > Original title");
    expect(chip?.dataset.mentionContext).toBe("Original Circle");
    expect(document.querySelector("[role='dialog']")?.textContent).toContain("Product Circle");
    expect(document.querySelector("[role='dialog']")?.textContent).toContain(postTitle);
  });
});
