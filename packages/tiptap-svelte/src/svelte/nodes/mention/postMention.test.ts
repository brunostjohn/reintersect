// @vitest-environment jsdom

import type { NavigationTarget } from "#svelte/navigation/types.ts";
import { queries } from "@reintersect/zero";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PostMention from "./PostMention.svelte";

const { post, postTitle, readQuery, prefetchNavigation, resolveSrcset } = vi.hoisted(() => {
  const titleText =
    "A deliberately long post title that demonstrates how interactive post mentions stay compact without discarding their complete title";

  return {
    readQuery:
      vi.fn<
        (getQuery: () => unknown) => {
          current: unknown;
          error: undefined;
          notFound: boolean;
        }
      >(),
    prefetchNavigation: vi.fn<(getTarget: () => NavigationTarget | undefined) => void>(),
    resolveSrcset: vi.fn(
      (_source: { image?: string | null; imageTransformedAt?: number | Date | null }) =>
        undefined as string | undefined,
    ),
    postTitle: titleText,
    post: {
      author: null,
      commentCount: 0,
      content: null,
      createdAt: null,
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
  useZeroQuery: readQuery,
}));
vi.mock("@reintersect/ui", async () => {
  const { default: FacehashAvatar } = await import(
    "#svelte/nodes/mention/cards/FacehashAvatarStub.test.svelte"
  );

  return {
    cn: (...values: unknown[]) => values.filter(Boolean).join(" "),
    FacehashAvatar,
    Skeleton: vi.fn(),
    Tooltip: {},
    useIsPhone: () => ({ current: false }),
    useTimestamp: () => ({ time: "" }),
  };
});
vi.mock("$app/navigation", () => ({ goto: vi.fn() }));
vi.mock("@sentry/svelte", () => ({ captureException: vi.fn() }));
vi.mock("./MentionShell.svelte", () => import("./MentionShell.test.svelte"));
vi.mock("./searchContext", () => ({
  useOptionalMentionAdapter: () => ({ prefetchNavigation }),
  useMentionAdapter: () => ({
    imageResolver: (image?: string | null) => (image ? `https://apollo.test/${image}` : undefined),
    imageSrcsetResolver: resolveSrcset,
  }),
}));

const mounted: Array<ReturnType<typeof mount>> = [];

beforeEach(() => {
  readQuery.mockReset();
  prefetchNavigation.mockClear();
  resolveSrcset.mockReset();
  readQuery.mockReturnValue({ current: post, error: undefined, notFound: false });
});

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
});

describe("PostMention", () => {
  it.each(["pointerenter", "focus"])(
    "supplies the host a resolved target only on %s and releases on exit",
    (event) => {
      const component = mount(PostMention, {
        target: document.body,
        props: { id: "post-1", label: "Post", serializedType: "post" },
      });
      mounted.push(component);
      flushSync();

      expect(readQuery.mock.calls[0]?.[0]()).toEqual(queries.posts.reference({ postId: "post-1" }));
      const getTarget = prefetchNavigation.mock.calls[0]?.[0];
      expect(getTarget?.()).toBeUndefined();

      const chip = document.querySelector<HTMLElement>(".mention-chip");
      chip?.dispatchEvent(new Event(event));
      flushSync();
      const target = {
        kind: "post",
        id: "post-1",
        teamId: "team-1",
        href: "/circles/product/conversation/post-1",
      };
      expect(getTarget?.()).toEqual(target);

      chip?.dispatchEvent(new Event(event === "focus" ? "blur" : "pointerleave"));
      flushSync();
      expect(getTarget?.()).toBeUndefined();

      chip?.dispatchEvent(new Event(event));
      flushSync();
      expect(getTarget?.()).toEqual(target);
    },
  );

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

  it("feeds the author rung from the adapter's srcset resolver into the hover card", () => {
    const author = {
      id: "member-1",
      kind: "member" as const,
      displayName: null,
      avatarUrl: null,
      member: {
        id: "member-1",
        userId: "user-1",
        organizationId: "org-1",
        user: {
          name: "Ada",
          firstName: null,
          lastName: null,
          image: "avatars/ada.png",
          imageTransformedAt: 1_700_000_000_000,
        },
      },
      appStream: null,
    };
    const srcset = "https://apollo.test/avatars/ada.png__v/w64.webp 64w";

    readQuery.mockReturnValue({ current: { ...post, author }, error: undefined, notFound: false });
    resolveSrcset.mockReturnValue(srcset);

    const component = mount(PostMention, {
      target: document.body,
      props: { id: "post-1", label: "Post", serializedType: "post" },
    });
    mounted.push(component);
    flushSync();

    const avatar = document.querySelector<HTMLImageElement>("[role='dialog'] img");

    expect(resolveSrcset).toHaveBeenCalledWith(author.member.user);
    expect(avatar?.getAttribute("src")).toBe("https://apollo.test/avatars/ada.png");
    expect(avatar?.getAttribute("srcset")).toBe(srcset);
    expect(avatar?.getAttribute("sizes")).toBe("16px");
  });
});
