// @vitest-environment jsdom

import type { ReactiveQuery } from "#svelte/adapters/reactiveQuery.ts";
import type { StoryEditorAdapter, StoryGateLabel } from "./types.ts";
import { m } from "@reintersect/copy/messages";
import { type Component, flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { settledQuery } from "#svelte/adapters/reactiveQuery.ts";
import HiddenBlockNode from "#svelte/nodes/story/hidden/HiddenBlockNode.svelte";
import HiddenInlineNode from "#svelte/nodes/story/hidden/HiddenInlineNode.svelte";
import PrivateSectionNode from "#svelte/nodes/story/privateSection/PrivateSectionNode.svelte";
import StoryRegionNode from "#svelte/nodes/story/storyRegion/StoryRegionNode.svelte";
import StoryTitleNode from "#svelte/nodes/story/storyTitle/StoryTitleNode.svelte";

vi.mock("@reintersect/ui/emojiPicker", () => ({ EmojiPicker: vi.fn() }));

const STORY_EDITOR_ADAPTER_KEY = Symbol.for("@reintersect/tiptap/story-editor-adapter");
const RICH_CONTENT_INTERACTIVE_KEY = Symbol.for("@reintersect/tiptap/rich-content-interactive");

const CIRCLE_GATE = "circle:team-design";

const LOADING_QUERY: ReactiveQuery<StoryGateLabel> = {
  current: undefined,
  status: "loading",
  stale: false,
  error: undefined,
  details: { source: "static" },
};

const adapterWith = (query: ReactiveQuery<StoryGateLabel>): StoryEditorAdapter => ({
  storyId: "story-1",
  audienceLabel: "Acme",
  useGateLabel: () => query,
  agentNoun: {
    lower: "agent",
    lowerPlural: "agents",
    title: "Agent",
    titlePlural: "Agents",
    indefinite: "an agent",
  },
});

const mounted: Array<ReturnType<typeof mount>> = [];

interface RenderOptions {
  component: Component<any>;
  props?: Record<string, unknown>;
  adapter?: StoryEditorAdapter;
}

const render = ({ component, props = {}, adapter }: RenderOptions) => {
  mounted.push(
    mount(component, {
      target: document.body,
      props,
      context: new Map<symbol, unknown>([
        [RICH_CONTENT_INTERACTIVE_KEY, { current: false }],
        ...(adapter ? [[STORY_EDITOR_ADAPTER_KEY, adapter] as const] : []),
      ]),
    }),
  );
  flushSync();
};

const lock = () => document.querySelector("[data-story-private-lock]");

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
});

describe("PrivateSectionNode", () => {
  it("names the audience the adapter resolves on the lock", () => {
    render({
      component: PrivateSectionNode,
      props: { gate: CIRCLE_GATE, blockId: "block-1" },
      adapter: adapterWith(
        settledQuery({ kind: "circle", label: "Design", people: [], peopleCount: 4 }),
      ),
    });

    expect(lock()?.getAttribute("aria-label")).toBe(
      m.editor_stories_gate_circle({ circle: "Design" }),
    );
  });

  it("keeps the lock and reads Private while the audience loads", () => {
    render({
      component: PrivateSectionNode,
      props: { gate: CIRCLE_GATE, blockId: "block-1" },
      adapter: adapterWith(LOADING_QUERY),
    });

    expect(lock()?.getAttribute("aria-label")).toBe(m.editor_stories_gate_private());
  });

  it("reads Private without an adapter or with a malformed gate", () => {
    render({ component: PrivateSectionNode, props: { gate: CIRCLE_GATE, blockId: "block-1" } });
    render({ component: PrivateSectionNode, props: { gate: "everyone", blockId: "block-2" } });

    const locks = document.querySelectorAll("[data-story-private-lock]");

    expect(locks).toHaveLength(2);
    for (const element of locks) {
      expect(element.getAttribute("aria-label")).toBe(m.editor_stories_gate_private());
    }
  });

  it("keeps the lock out of the editable content and out of copies", () => {
    render({
      component: PrivateSectionNode,
      props: { gate: CIRCLE_GATE, contentAttributes: { "data-node-view-content": "" } },
    });

    const hole = document.querySelector("[data-node-view-content]");

    expect(lock()?.getAttribute("contenteditable")).toBe("false");
    expect(lock()?.hasAttribute("data-rei-copy-ignore")).toBe(true);
    expect(lock()?.hasAttribute("data-anchor-skip")).toBe(true);
    expect(hole?.contains(lock())).toBe(false);
    expect(hole?.hasAttribute("data-story-private-content")).toBe(true);
  });

  it("sits the lock beside the content with no gutter rule or audience label", () => {
    render({
      component: PrivateSectionNode,
      props: { gate: CIRCLE_GATE, blockId: "block-1" },
      adapter: adapterWith(
        settledQuery({ kind: "circle", label: "Design", people: [], peopleCount: 4 }),
      ),
    });

    const section = document.querySelector("section");

    expect(lock()?.parentElement).toBe(section);
    expect(lock()?.nextElementSibling?.hasAttribute("data-story-private-content")).toBe(true);
    expect(section?.textContent?.trim()).toBe("");
    expect(section?.className).not.toMatch(/(^|\s)bg-/);
  });
});

describe("StoryTitleNode", () => {
  it("shows the emoji bare beside the title", () => {
    render({ component: StoryTitleNode, props: { emoji: "🚀" } });

    expect(document.body.textContent).toContain("🚀");
    expect(document.querySelector("button")).toBeNull();
  });

  it("shows the placeholder only for an empty title", () => {
    render({ component: StoryTitleNode, props: { emoji: null, empty: true } });

    expect(document.body.textContent).toContain(m.editor_stories_title_placeholder());
  });

  it("offers the emoji picker only while editable", () => {
    render({
      component: StoryTitleNode,
      props: { emoji: "🚀", editable: true, onEmojiPick: () => undefined },
    });

    expect(document.querySelector("button")?.getAttribute("aria-label")).toBe(
      m.editor_stories_emoji_change(),
    );
  });

  it("keeps the emoji slot and its picker even before an emoji is set", () => {
    render({
      component: StoryTitleNode,
      props: { emoji: null, editable: true, onEmojiPick: () => undefined },
    });

    const button = document.querySelector("button");

    expect(button?.getAttribute("aria-label")).toBe(m.editor_stories_emoji_change());
    expect(button?.querySelector("svg")).not.toBeNull();
    expect(document.querySelectorAll("button")).toHaveLength(1);
  });

  it("reserves the same emoji slot when reading", () => {
    render({ component: StoryTitleNode, props: { emoji: null } });

    expect(document.querySelector("[data-story-title-row] svg")).not.toBeNull();
    expect(document.querySelector("button")).toBeNull();
  });
});

describe("StoryRegionNode", () => {
  it.each([
    ["now", m.editor_stories_region_now()],
    ["history", m.editor_stories_region_history()],
  ])("labels the %s region", (kind, label) => {
    render({ component: StoryRegionNode, props: { kind } });

    expect(document.querySelector("h2")?.textContent?.trim()).toBe(label);
  });

  it("renders nothing for an unknown region", () => {
    render({ component: StoryRegionNode, props: { kind: "later" } });

    expect(document.querySelector("h2")).toBeNull();
  });
});

describe("hidden anchors", () => {
  it.each([
    ["block", HiddenBlockNode],
    ["inline", HiddenInlineNode],
  ] as const)("renders the %s anchor empty and hidden from assistive tech", (kind, component) => {
    render({ component });

    const anchor = document.querySelector(`[data-story-hidden="${kind}"]`);

    expect(anchor?.getAttribute("aria-hidden")).toBe("true");
    expect(anchor?.textContent).toBe("");
  });
});
