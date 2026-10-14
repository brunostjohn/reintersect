// @vitest-environment jsdom

import type { NavigationTarget } from "#svelte/navigation/types.ts";
import type { PostMentionData } from "./types";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { settledQuery } from "#svelte/adapters/reactiveQuery.ts";
import { mentionDataStub } from "./mentionDataFixtures";
import PostMention from "./PostMention.svelte";

const { prefetchNavigation } = vi.hoisted(() => ({
  prefetchNavigation: vi.fn<(getTarget: () => NavigationTarget | undefined) => void>(),
}));

const POST_TITLE =
  "A deliberately long post title that demonstrates how interactive post mentions stay compact without discarding their complete title";

const post: PostMentionData = {
  title: {
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text: POST_TITLE }] }],
  },
  content: null,
  createdAt: null,
  replyCount: 0,
  href: "/circles/product/conversation/post-1",
  circle: { id: "team-1", name: "Product Circle", emoji: "🧭", href: "/circles/product" },
  author: undefined,
};

vi.mock("#svelte/readOnlyPresets/presets.ts", async () => {
  const { StarterKit } = await import("@tiptap/starter-kit");

  return { getReadOnlyPresetExtensions: () => [StarterKit] };
});
const uiStubs = vi.hoisted(() => {
  const create = async () => {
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
  };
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
vi.mock("@reintersect/ui/useTimestamp", async (importOriginal) => {
  const { useTimestamp } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), useTimestamp };
});
vi.mock("@reintersect/ui/components/FacehashAvatar", async () => ({
  default: (await uiStubs()).FacehashAvatar,
}));
vi.mock("@reintersect/ui/components/Skeleton", async () => ({
  default: (await uiStubs()).Skeleton,
}));
vi.mock("$app/navigation", () => ({ goto: vi.fn() }));
vi.mock("@sentry/svelte", () => ({ captureException: vi.fn() }));
vi.mock("./MentionShell.svelte", () => import("./MentionShell.test.svelte"));
vi.mock("./searchContext", () => ({
  useOptionalMentionAdapter: () => ({ prefetchNavigation }),
}));

const mounted: Array<ReturnType<typeof mount>> = [];

interface RenderOptions {
  readonly label?: string;
  readonly emoji?: string;
  readonly contextLabel?: string;
  readonly data?: PostMentionData;
}

const render = ({ label = "Post", emoji, contextLabel, data = post }: RenderOptions = {}) => {
  const component = mount(PostMention, {
    target: document.body,
    props: {
      data: mentionDataStub({ usePost: () => settledQuery(data) }),
      id: "post-1",
      label,
      serializedType: "post",
      emoji,
      contextLabel,
    },
  });
  mounted.push(component);
  flushSync();
};

beforeEach(() => {
  prefetchNavigation.mockClear();
});

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
});

describe("PostMention", () => {
  it.each(["pointerenter", "focus"])(
    "supplies the host a resolved target only on %s and releases on exit",
    (event) => {
      render();

      const getTarget = prefetchNavigation.mock.calls[0]?.[0];
      expect(prefetchNavigation).toHaveBeenCalledTimes(1);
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
    render({
      label: "Original Circle > Original title",
      emoji: "📌",
      contextLabel: "Original Circle",
    });

    const chip = document.querySelector<HTMLElement>(".mention-chip");
    const titleElement = Array.from(chip?.querySelectorAll("span") ?? []).find(
      (element) => element.textContent === POST_TITLE,
    );

    expect(chip?.textContent).toContain("🧭");
    expect(chip?.textContent).toContain(POST_TITLE);
    expect(chip?.textContent).not.toContain("Product Circle");
    expect(chip?.querySelector("svg")).toBeNull();
    expect(chip?.getAttribute("href")).toBe("/circles/product/conversation/post-1");
    expect(titleElement?.className).toContain("max-w-[60ch]");
    expect(titleElement?.className).toContain("truncate");
    expect(chip?.getAttribute("aria-label")).toBe(
      `Conversation mention: Product Circle, ${POST_TITLE}`,
    );
    expect(chip?.dataset.text).toBe("Original Circle > Original title");
    expect(chip?.dataset.mentionContext).toBe("Original Circle");
    expect(document.querySelector("[role='dialog']")?.textContent).toContain("Product Circle");
    expect(document.querySelector("[role='dialog']")?.textContent).toContain(POST_TITLE);
  });

  it("feeds the adapter's author image and srcset into the hover card", () => {
    const srcset = "https://apollo.test/avatars/ada.png__v/w64.webp 64w";

    render({
      data: {
        ...post,
        author: {
          id: "member-1",
          kind: "member",
          name: "Ada",
          imageUrl: "https://apollo.test/avatars/ada.png",
          imageSrcset: srcset,
          href: "/people/member-1",
        },
      },
    });

    const avatar = document.querySelector<HTMLImageElement>("[role='dialog'] img");

    expect(avatar?.getAttribute("src")).toBe("https://apollo.test/avatars/ada.png");
    expect(avatar?.getAttribute("srcset")).toBe(srcset);
    expect(avatar?.getAttribute("sizes")).toBe("16px");
  });

  it("stays loading while the post has no circle yet", () => {
    render({ data: { ...post, href: undefined, circle: undefined } });

    expect(document.querySelector(".mention-chip")?.getAttribute("href")).toBeNull();
  });
});
