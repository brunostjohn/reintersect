import { getInitialConversationEventPageQuery, queries } from "@reintersect/zero";
import { fireEvent, render } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PREFETCH_INTENT_REST_MS } from "$lib/prefetches/usePrefetchIntent.svelte";
import PostReference from "./PostReference.svelte";

const { readQuery, prefetch, phone, cardProps } = vi.hoisted(() => ({
  readQuery:
    vi.fn<(query: () => unknown) => { current: unknown; notFound: boolean; error: undefined }>(),
  prefetch: vi.fn((_options: () => { queries?: unknown; ttl?: string }) => ({})),
  phone: { current: false },
  cardProps: [] as Record<string, unknown>[],
}));

vi.mock("@reintersect/zero-svelte", () => ({ useZeroQuery: readQuery, usePrefetch: prefetch }));
vi.mock("$lib/components/zero", () => ({ useZeroQuery: readQuery }));
vi.mock("$lib/hooks/useFeatureFlag.svelte", () => ({
  useFeatureFlag: () => ({ flagValue: false }),
}));
vi.mock("$lib/prefetches/useTeamChatSurface.svelte", () => ({
  useTeamChatSurface: () => ({ state: "legacy" }),
}));
vi.mock("$lib/prefetches/useCirclePanePrefetch.svelte", () => ({
  useCirclePanePrefetch: () => undefined,
}));
vi.mock("$lib/prefetches/useCircleChatPrefetch.svelte", () => ({
  useCircleChatStreamPrefetch: () => undefined,
}));
vi.mock("$lib/utils", () => ({
  wrapApollo: (key: string | null | undefined) => (key ? `https://apollo.test/${key}` : undefined),
}));
vi.mock("@reintersect/ui", async () => {
  const { default: Primitive } = await import("./ReferencePrimitive.test.svelte");

  return {
    cn: (...values: unknown[]) => values.filter(Boolean).join(" "),
    useIsPhone: () => phone,
    HoverCard: { Root: Primitive, Content: Primitive, Trigger: Primitive },
    Drawer: { Root: Primitive, Content: Primitive, Trigger: Primitive, Title: Primitive },
  };
});
vi.mock("@reintersect/tiptap-svelte", async () => {
  const { default: Primitive } = await import("./ReferencePrimitive.test.svelte");
  const RecordingCard = (...args: Parameters<typeof Primitive>) => {
    cardProps.push({ ...args[1] });
    return Primitive(...args);
  };

  return {
    conversationTitleLabel: (_value: unknown, fallback: string) => fallback,
    getMentionDisplayLabel: (value: string) => value,
    MentionCardSkeleton: Primitive,
    MentionErrorCard: Primitive,
    MentionUnavailableCard: Primitive,
    PostMentionCard: RecordingCard,
    ReplyMentionCard: RecordingCard,
  };
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  phone.current = false;
  prefetch.mockClear();
  cardProps.length = 0;
  readQuery.mockReset();
  readQuery.mockReturnValue({ current: undefined, notFound: false, error: undefined });
  readQuery.mockReturnValueOnce({
    current: { teamId: "circle-1", team: { slug: "product", name: "Product", emoji: "#" } },
    notFound: false,
    error: undefined,
  });
});

afterEach(() => {
  vi.useRealTimers();
});

const STAMP = 1_756_000_000_000;

const hover = async (trigger: HTMLElement) => {
  await fireEvent(trigger, new Event("pointerenter"));
  await fireEvent.pointerMove(trigger, { pointerType: "mouse", movementX: 3 });
  vi.advanceTimersByTime(PREFETCH_INTENT_REST_MS);
  await tick();
};

const options = () => prefetch.mock.calls.map(([getOptions]) => getOptions());
const inactive = Array.from({ length: 11 }, () => ({ queries: undefined, ttl: "2m" }));
const active = [
  { queries: queries.posts.thisPost({ postId: "post-1" }), ttl: "2m" },
  {
    queries: getInitialConversationEventPageQuery({ postId: "post-1", teamId: "circle-1" }),
    ttl: "2m",
  },
  ...inactive.slice(2, 6),
  { queries: queries.referenceContexts.forPost({ postId: "post-1" }), ttl: "2m" },
  {
    queries: queries.events.replyReferences({ postId: "post-1", teamId: "circle-1" }),
    ttl: "2m",
  },
  {
    queries: queries.events.postReadWatermark({ postId: "post-1", teamId: "circle-1" }),
    ttl: "2m",
  },
  {
    queries: queries.events.threadReadWatermarks({ postId: "post-1", teamId: "circle-1" }),
    ttl: "2m",
  },
  ...inactive.slice(10),
];

describe("PostReference", () => {
  it.each(["pointer", "focus"])("warms on %s intent and releases on exit", async (intent) => {
    const view = render(PostReference, { postId: "post-1", fallbackTitle: "Source post" });
    await tick();
    const trigger = view.getByRole("link", { name: "Product, Source post" });

    expect(readQuery).toHaveBeenCalledTimes(3);
    expect(readQuery.mock.calls[0]?.[0]()).toEqual(queries.posts.reference({ postId: "post-1" }));
    expect(trigger.getAttribute("href")).toBe("/circles/product/conversation/post-1");
    expect(options()).toEqual(inactive);

    const arm = () =>
      intent === "pointer" ? hover(trigger) : fireEvent(trigger, new Event("focusin"));

    await arm();
    expect(options()).toEqual(active);
    await fireEvent(trigger, new Event(intent === "pointer" ? "pointerleave" : "focusout"));
    expect(options()).toEqual(inactive);
    await arm();
    expect(options()).toEqual(active);
    view.unmount();
  });

  it.each([false, true])("keeps preloads while details are open (phone: %s)", async (mobile) => {
    phone.current = mobile;
    const view = render(PostReference, { postId: "post-1", fallbackTitle: "Source post" });
    await tick();

    expect(options()).toEqual(inactive);
    await fireEvent.click(view.getByRole("button", { name: "Open details" }));
    expect(options()).toEqual(active);
    const trigger = view.getByRole(mobile ? "button" : "link", { name: "Product, Source post" });
    await hover(trigger);
    await fireEvent(trigger, new Event("pointerleave"));
    expect(options()).toEqual(active);
    await fireEvent.click(view.getByRole("button", { name: "Close details" }));
    expect(options()).toEqual(inactive);
  });

  it.each([null, "parent-1"])(
    "preserves source reply navigation (parent: %s)",
    async (repliesToId) => {
      const view = render(PostReference, {
        postId: "post-1",
        fallbackTitle: "Source post",
        sourceComment: {
          id: "reply-1",
          repliesToId,
          content: null,
          createdAt: 1,
          authorId: "member-1",
          authorName: "Author",
          authorImageUrl: undefined,
          authorImageSrcset: undefined,
          authorKind: "member" as const,
        },
      });
      await tick();

      expect(view.getByRole("link").getAttribute("href")).toBe(
        repliesToId
          ? "/circles/product/conversation/post-1#reply-parent-1-subreply-reply-1"
          : "/circles/product/conversation/post-1#reply-reply-1",
      );
      await hover(view.getByRole("link"));
      expect(options()[2]).toEqual({
        queries: queries.events.conversationEventByRowKey({
          postId: "post-1",
          teamId: "circle-1",
          rowKey: "reply-1",
        }),
        ttl: "2m",
      });
      await fireEvent(view.getByRole("link"), new Event("pointerleave"));
      expect(options()).toEqual(inactive);
    },
  );

  it("does not preload an unavailable post even when details open", async () => {
    readQuery.mockReset();
    readQuery.mockReturnValue({ current: undefined, notFound: true, error: undefined });
    const view = render(PostReference, { postId: "post-1", fallbackTitle: "Missing post" });
    await tick();
    await fireEvent.click(view.getByRole("button", { name: "Open details" }));

    expect(options()).toEqual(inactive);
    expect(view.container.querySelector("a")?.hasAttribute("href")).toBe(false);
  });

  it.each([
    [STAMP, true],
    [null, false],
  ])("hands the reply author rung to the card (stamp: %s)", async (stamp, stamped) => {
    render(PostReference, {
      postId: "post-1",
      fallbackTitle: "Source post",
      sourceComment: {
        id: "reply-1",
        repliesToId: null,
        content: null,
        createdAt: 1,
        authorId: "member-1",
        authorName: "Author",
        authorImageUrl: "https://apollo.test/avatars/author.png",
        authorImageSrcset: stamped
          ? "https://apollo.test/avatars/author.png__v/w64.webp 64w"
          : undefined,
        authorKind: "member" as const,
      },
    });
    await tick();
    const card = cardProps.at(-1);

    expect(card?.authorImageUrl).toBe("https://apollo.test/avatars/author.png");
    if (stamped) {
      expect(card?.authorImageSrcset).toContain(
        "https://apollo.test/avatars/author.png__v/w64.webp 64w",
      );
    } else {
      expect(card?.authorImageSrcset).toBeUndefined();
    }
  });
});
