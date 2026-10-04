// @vitest-environment jsdom

import type { JSONContent } from "@tiptap/core";
import type { Component } from "svelte";
import { emojiNodePresentation, emojiVersionSample } from "@reintersect/tiptap/isomorphic/emoji";
import { Option } from "effect";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import InteractiveContent from "./InteractiveContent.svelte";
import StaticContent from "./StaticContent.svelte";

const probe = vi.hoisted(() => ({ unsupported: new Set<string>(), calls: [] as string[] }));

vi.mock("is-emoji-supported", () => ({
  isEmojiSupported: (unicode: string) => {
    probe.calls.push(unicode);
    return !probe.unsupported.has(unicode);
  },
}));

const RICH_CONTENT_INTERACTIVE_KEY = Symbol.for("@reintersect/tiptap/rich-content-interactive");

const shaking = Option.getOrThrow(emojiNodePresentation("shaking"));
const tada = Option.getOrThrow(emojiNodePresentation("tada"));
const shakingSample = Option.getOrThrow(emojiVersionSample(shaking.version));

probe.unsupported.add(shakingSample);

const emoji = (name: string): JSONContent => ({ type: "emoji", attrs: { name } });

const CONTENT: JSONContent = {
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [emoji("shaking"), { type: "text", text: " and " }, emoji("tada")],
    },
  ],
};

const MIXED_CONTENT: JSONContent = {
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [
        emoji("shaking"),
        { type: "customEmoji", attrs: { id: "emoji-1", name: "shipit" } },
        { type: "text", text: " and " },
        emoji("tada"),
      ],
    },
  ],
};

const mounted: Array<ReturnType<typeof mount>> = [];

const render = (component: Component<any>, props: Record<string, unknown>) => {
  mounted.push(
    mount(component, {
      target: document.body,
      props,
      context: new Map([[RICH_CONTENT_INTERACTIVE_KEY, { current: false }]]),
    }),
  );
  flushSync();
};

const emojiSpan = (name: string) =>
  document.querySelector<HTMLElement>(`span[data-type="emoji"][data-name="${name}"]`);

const expectFallback = async () => {
  await vi.waitFor(() => expect(emojiSpan("shaking")?.querySelector("img")).not.toBeNull());

  const image = emojiSpan("shaking")?.querySelector("img");
  expect(image?.getAttribute("src")).toBe(shaking.fallbackImage);
  expect(image?.getAttribute("alt")).toBe("shaking_face emoji");
  expect(image?.getAttribute("draggable")).toBe("false");
  expect(emojiSpan("tada")?.textContent).toBe(tada.character);
  expect(emojiSpan("tada")?.querySelector("img")).toBeNull();
};

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
});

describe("emoji fallbacks", () => {
  it("renders characters first, then swaps an unsupported emoji in static HTML", async () => {
    render(StaticContent, { content: CONTENT, type: "posts", config: {}, memoKey: "emoji" });

    expect(emojiSpan("shaking")?.textContent).toBe(shaking.character);
    await expectFallback();
  });

  it("swaps an unsupported emoji rendered by the interactive renderer", async () => {
    render(InteractiveContent, { content: MIXED_CONTENT, type: "posts", config: {} });

    await expectFallback();
  });

  it("probes each emoji version once", () => {
    expect(probe.calls.filter((unicode) => unicode === shakingSample)).toHaveLength(1);
    expect(new Set(probe.calls).size).toBe(probe.calls.length);
  });
});
