// @vitest-environment jsdom

import type { Component } from "svelte";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PersonMentionCard from "./PersonMentionCard.svelte";
import PostMentionCard from "./PostMentionCard.svelte";
import ReplyMentionCard from "./ReplyMentionCard.svelte";

vi.mock("@reintersect/ui", async () => {
  const { default: FacehashAvatar } = await import("./FacehashAvatarStub.test.svelte");

  return {
    cn: (...classes: unknown[]) => classes.filter(Boolean).join(" "),
    relativeAge: () => "",
    useIsPhone: () => ({ current: false }),
    useTimestamp: () => ({ time: "1m" }),
    FacehashAvatar,
  };
});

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
