// @vitest-environment jsdom

import type { Component } from "svelte";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PersonMentionCard from "./PersonMentionCard.svelte";
import PostMentionCard from "./PostMentionCard.svelte";
import ReplyMentionCard from "./ReplyMentionCard.svelte";

const uiStubs = vi.hoisted(() => {
  const create = async () => {
    const { default: Skeleton } = await import("./SkeletonStub.test.svelte");
    const { default: FacehashAvatar } = await import("./FacehashAvatarStub.test.svelte");
    const { default: ReintersectMarkAvatar } = await import(
      "./ReintersectMarkAvatarStub.test.svelte"
    );

    return {
      cn: (...classes: unknown[]) => classes.filter(Boolean).join(" "),
      relativeAge: () => "",
      useIsPhone: () => ({ current: false }),
      useTimestamp: () => ({ time: "1m" }),
      FacehashAvatar,
      ReintersectMarkAvatar,
      Skeleton,
    };
  };
  const cache: { stubs?: Promise<Awaited<ReturnType<typeof create>>> } = {};

  return () => (cache.stubs ??= Promise.resolve(create()));
});

vi.mock("@reintersect/ui/utils", async (importOriginal) => {
  const { cn } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), cn };
});
vi.mock("@reintersect/ui/relativeAge", async (importOriginal) => {
  const { relativeAge } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), relativeAge };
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
vi.mock("@reintersect/ui/components/ReintersectMarkAvatar", async () => ({
  default: (await uiStubs()).ReintersectMarkAvatar,
}));
vi.mock("@reintersect/ui/components/Skeleton", async () => ({
  default: (await uiStubs()).Skeleton,
}));

vi.mock("runed", async (importOriginal) => ({
  ...(await importOriginal<typeof import("runed")>()),
  useResizeObserver: () => undefined,
}));

const IMAGE_URL = "https://apollo.test/avatars/ada.png";

const SRCSET =
  "https://apollo.test/avatars/ada.png__v/w64.webp 64w, https://apollo.test/avatars/ada.png__v/w128.webp 128w";

const mounted: Array<{ component: ReturnType<typeof mount>; target: HTMLElement }> = [];

const render = <Props extends Record<string, unknown>>(Card: Component<Props>, props: Props) => {
  const target = document.createElement("div");
  document.body.append(target);
  mounted.push({ component: mount(Card, { target, props }), target });
  flushSync();
  return target;
};

beforeEach(() => {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
    })),
  );
});

afterEach(async () => {
  await Promise.all(mounted.map(({ component }) => unmount(component)));
  for (const { target } of mounted.splice(0)) target.remove();
  vi.unstubAllGlobals();
});

describe("mention card avatars", () => {
  it("shows a name skeleton and passes avatar loading while a reply author is unloaded", () => {
    const target = render(ReplyMentionCard, {
      authorId: "ada",
      parentTitle: "Launch",
    });

    expect(target.querySelector('[data-testid="skeleton"]')).not.toBeNull();
    expect(target.querySelector("[data-avatar-loading]")).not.toBeNull();
    expect(target.textContent).not.toContain("Unknown member");
  });

  it.each([
    [SRCSET, SRCSET],
    [undefined, null],
  ])("puts the person rung on the rendered image (srcset: %s)", (imageSrcset, expected) => {
    const image = render(PersonMentionCard, {
      id: "ada",
      name: "Ada Lovelace",
      imageUrl: IMAGE_URL,
      imageSrcset,
      isSelf: false,
    }).querySelector("img");

    expect(image?.getAttribute("srcset")).toBe(expected);
    expect(image?.getAttribute("sizes")).toBe("36px");
  });

  it("puts the post author rung on the rendered image", () => {
    const author = { authorId: "ada", authorName: "Ada Lovelace", authorImageUrl: IMAGE_URL };
    const stamped = render(PostMentionCard, {
      ...author,
      postTitle: "Launch",
      authorImageSrcset: SRCSET,
    }).querySelector("img");
    const legacy = render(PostMentionCard, { ...author, postTitle: "Launch" }).querySelector("img");

    expect(stamped?.getAttribute("srcset")).toBe(SRCSET);
    expect(stamped?.getAttribute("sizes")).toBe("16px");
    expect(legacy?.hasAttribute("srcset")).toBe(false);
    expect(legacy?.getAttribute("src")).toBe(IMAGE_URL);
  });

  it("drops the byline for a conversation Reintersect derived from chat", () => {
    const target = render(PostMentionCard, {
      authorId: "reintersect",
      authorName: "Reintersect",
      authorImageUrl: IMAGE_URL,
      authorKind: "agent" as const,
      postTitle: "Weekly planning call moved to Tuesday at 10am",
      href: "/circles/launch/conversation/post-1",
    });

    expect(target.querySelector('[data-testid="reintersect-mark-avatar"]')).toBeNull();
    expect(target.querySelector("img")).toBeNull();
    expect(target.textContent).not.toContain("Reintersect");
    expect(target.textContent).toContain("Weekly planning call moved to Tuesday at 10am");
  });

  it("puts the reply author rung on the rendered image", () => {
    const author = { authorId: "ada", authorName: "Ada Lovelace", authorImageUrl: IMAGE_URL };
    const stamped = render(ReplyMentionCard, {
      ...author,
      parentTitle: "Launch",
      authorImageSrcset: SRCSET,
    }).querySelector("img");
    const legacy = render(ReplyMentionCard, { ...author, parentTitle: "Launch" }).querySelector(
      "img",
    );

    expect(stamped?.getAttribute("srcset")).toBe(SRCSET);
    expect(stamped?.getAttribute("sizes")).toBe("16px");
    expect(legacy?.hasAttribute("srcset")).toBe(false);
    expect(legacy?.getAttribute("src")).toBe(IMAGE_URL);
  });
});
