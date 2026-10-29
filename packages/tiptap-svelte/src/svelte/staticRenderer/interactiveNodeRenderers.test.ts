// @vitest-environment jsdom

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createRender } from "@humanspeak/svelte-render";
import { Schema } from "@tiptap/pm/model";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import AgentBlockNode from "#svelte/nodes/agentBlock/AgentBlockNode.svelte";
import CustomEmojiNode from "#svelte/nodes/customEmoji/CustomEmojiNode.svelte";
import ExternalReferenceNode from "#svelte/nodes/externalReference/ExternalReferenceNode.svelte";
import MentionNode from "#svelte/nodes/mention/MentionNode.svelte";
import QuoteNode from "#svelte/nodes/quote/QuoteNode.svelte";
import ReferenceBlockNode from "#svelte/nodes/referenceBlock/ReferenceBlockNode.svelte";
import VideoNode from "#svelte/nodes/video/components/VideoNode.svelte";
import VideoMomentNode from "#svelte/nodes/videoMoment/VideoMomentNode.svelte";
import { RawHtml, StaticNodeViewWrapper } from "./components";
import { interactiveNodeRenderers } from "./interactiveNodeRenderers";

vi.mock("#svelte/nodes/agentBlock/AgentBlockNode.svelte", () => ({ default: vi.fn() }));
vi.mock("#svelte/nodes/codeBlock/InteractiveCodeBlock.svelte", () => ({ default: vi.fn() }));
vi.mock("#svelte/nodes/file/components/FileNodeChooser.svelte", () => ({ default: vi.fn() }));
vi.mock("#svelte/nodes/image/components/ImageNode.svelte", () => ({ default: vi.fn() }));
vi.mock("#svelte/nodes/mention/MentionNode.svelte", () => ({ default: vi.fn() }));
vi.mock("#svelte/nodes/poll/PollNode.svelte", () => ({ default: vi.fn() }));
vi.mock("#svelte/nodes/customEmoji/CustomEmojiNode.svelte", () => ({ default: vi.fn() }));
vi.mock("#svelte/nodes/quote/QuoteNode.svelte", () => ({ default: vi.fn() }));
vi.mock("#svelte/nodes/externalReference/ExternalReferenceNode.svelte", () => ({
  default: vi.fn(),
}));
vi.mock("#svelte/nodes/referenceBlock/ReferenceBlockNode.svelte", () => ({ default: vi.fn() }));
vi.mock("#svelte/nodes/video/components/VideoNode.svelte", () => ({ default: vi.fn() }));
vi.mock("#svelte/nodes/videoMoment/VideoMomentNode.svelte", () => ({ default: vi.fn() }));
vi.mock("#svelte/nodes/story/hidden/HiddenBlockNode.svelte", () => ({ default: vi.fn() }));
vi.mock("#svelte/nodes/story/hidden/HiddenInlineNode.svelte", () => ({ default: vi.fn() }));
vi.mock("#svelte/nodes/story/privateSection/PrivateSectionNode.svelte", () => ({
  default: vi.fn(),
}));
vi.mock("#svelte/nodes/story/storyRegion/StoryRegionNode.svelte", () => ({ default: vi.fn() }));
vi.mock("#svelte/nodes/story/storyTitle/StoryTitleNode.svelte", () => ({ default: vi.fn() }));

const mounted: Array<ReturnType<typeof mount>> = [];
const tiptapCss = readFileSync(join(process.cwd(), "src/svelte/staticRenderer/tiptap.css"), "utf8");

const schema = new Schema({
  nodes: {
    doc: { content: "block+" },
    paragraph: { content: "inline*", group: "block" },
    text: { group: "inline" },
    mention: { atom: true, group: "inline", inline: true },
    customEmoji: {
      atom: true,
      group: "inline",
      inline: true,
      attrs: {
        id: { default: "emoji-shipit" },
        name: { default: "shipit" },
      },
    },
    externalReference: {
      atom: true,
      group: "inline",
      inline: true,
      attrs: {
        provider: { default: "linear" },
        identifier: { default: "REI-123" },
        url: { default: "https://linear.app/reintersect/issue/REI-123" },
        title: { default: "Example issue" },
      },
    },
    referenceBlock: {
      atom: true,
      group: "block",
      attrs: {
        provider: { default: "github" },
        identifier: { default: "acme/api#12" },
        url: { default: "https://github.com/acme/api/pull/12" },
        title: { default: "Retry uploads" },
      },
    },
    agentBlock: {
      atom: true,
      group: "block",
      attrs: { kind: { default: "run" }, id: { default: "abc" } },
    },
    image: { atom: true, group: "block" },
    file: { atom: true, group: "block" },
    video: {
      atom: true,
      group: "block",
      attrs: {
        id: { default: "upload-1" },
        title: { default: "Launch demo" },
        size: { default: 1024 },
        type: { default: "video/mp4" },
        durationMs: { default: 42_000 },
        aspectRatio: { default: "16:9" },
        extra: { default: "ignored" },
      },
    },
    videoMoment: {
      atom: true,
      group: "inline",
      inline: true,
      attrs: {
        assetId: { default: "upload-1" },
        timeMs: { default: 42_000 },
        label: { default: "Launch demo" },
        extra: { default: "ignored" },
      },
    },
    codeBlock: {
      attrs: { language: { default: null } },
      code: true,
      content: "text*",
      group: "block",
    },
    quote: {
      attrs: { source: { default: null }, anchor: { default: null } },
      content: "block*",
      group: "block",
    },
  },
  marks: {
    strong: {},
  },
});

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
  document.head.querySelector("[data-test-tiptap-css]")?.remove();
});

describe("interactiveNodeRenderers", () => {
  it.each([
    ["mention", "span"],
    ["customEmoji", "span"],
    ["externalReference", "span"],
    ["referenceBlock", "div"],
    ["agentBlock", "div"],
    ["image", "div"],
    ["file", "div"],
    ["video", "div"],
    ["videoMoment", "span"],
    ["codeBlock", "div"],
    ["quote", "div"],
  ] as const)("wraps %s in a non-editable node view", (name, as) => {
    const config = interactiveNodeRenderers[name]({
      node: schema.node(name),
    });

    expect(config.component).toBe(StaticNodeViewWrapper);
    expect(config.props).toEqual({ as, nodeType: name });
    expect(config.children).toHaveLength(1);
  });

  it("passes reference attributes to the external-reference component", () => {
    const node = schema.node("externalReference");
    const config = interactiveNodeRenderers.externalReference({ node });

    expect(config.children[0]).toMatchObject({
      component: ExternalReferenceNode,
      props: node.attrs,
    });
  });

  it("passes custom emoji attributes to the custom emoji component", () => {
    const node = schema.node("customEmoji");
    const config = interactiveNodeRenderers.customEmoji({ node });

    expect(config.children[0]).toMatchObject({
      component: CustomEmojiNode,
      props: { id: "emoji-shipit", name: "shipit" },
    });
  });

  it("renders quoted children through the quote node", () => {
    const attrs = {
      source: { kind: "reply", id: "reply-1" },
      anchor: { exact: "Ship it", prefix: "", suffix: "", start: 0 },
    };
    const mention = createRender(MentionNode, { id: "member-1" });
    const config = interactiveNodeRenderers.quote({
      node: schema.node("quote", attrs, [schema.node("paragraph", null, [schema.text("Ship it")])]),
      children: ["<p>Ship it</p>", mention, "<p>with ", "Ada</p>"],
    });

    expect(config.children[0]).toMatchObject({
      component: QuoteNode,
      props: { attrs },
      children: [
        { component: RawHtml, props: { html: "<p>Ship it</p>" } },
        mention,
        { component: RawHtml, props: { html: "<p>with Ada</p>" } },
      ],
    });
  });

  it("passes reference attributes to the reference-block component", () => {
    const node = schema.node("referenceBlock");
    const config = interactiveNodeRenderers.referenceBlock({ node });

    expect(config.children[0]).toMatchObject({
      component: ReferenceBlockNode,
      props: node.attrs,
    });
  });

  it.each(["run", "decision"] as const)(
    "passes %s block attributes to the agent-block component",
    (kind) => {
      const node = schema.node("agentBlock", { kind, id: "abc" });
      const config = interactiveNodeRenderers.agentBlock({ node });

      expect(config.children[0]).toMatchObject({
        component: AgentBlockNode,
        props: { kind, id: "abc" },
      });
    },
  );

  it("passes video attributes to the video component", () => {
    const config = interactiveNodeRenderers.video({ node: schema.node("video") });

    expect(config.children[0]).not.toHaveProperty("props.extra");
    expect(config.children[0]).toMatchObject({
      component: VideoNode,
      props: {
        id: "upload-1",
        title: "Launch demo",
        size: 1024,
        type: "video/mp4",
        durationMs: 42_000,
        aspectRatio: "16:9",
      },
    });
  });

  it("passes moment attributes to the video moment component", () => {
    const config = interactiveNodeRenderers.videoMoment({ node: schema.node("videoMoment") });

    expect(config.children[0]).not.toHaveProperty("props.extra");
    expect(config.children[0]).toMatchObject({
      component: VideoMomentNode,
      props: { assetId: "upload-1", timeMs: 42_000, label: "Launch demo" },
    });
  });

  it("passes the complete code-block text to the interactive renderer", () => {
    const config = interactiveNodeRenderers.codeBlock({
      node: schema.node("codeBlock", { language: "typescript" }, [
        schema.text("const value = 1;\n", [schema.mark("strong")]),
        schema.text("return value;"),
      ]),
    });

    expect(config.children[0]).toMatchObject({
      props: {
        content: "const value = 1;\nreturn value;",
        language: "typescript",
      },
    });
  });

  it.each(["span", "div"] as const)("renders the %s node-view contract", (as) => {
    const component = mount(StaticNodeViewWrapper, {
      props: { as, nodeType: "referenceBlock" },
      target: document.body,
    });
    mounted.push(component);
    flushSync();

    const wrapper = document.body.firstElementChild;

    expect(wrapper?.tagName).toBe(as.toUpperCase());
    expect(wrapper?.getAttribute("contenteditable")).toBe("false");
    expect(wrapper?.hasAttribute("data-node-view-wrapper")).toBe(true);
    expect(wrapper?.getAttribute("data-node-type")).toBe("referenceBlock");
    expect(wrapper?.getAttribute("style")).toContain("white-space: normal");
  });

  it("renders inline node-view wrappers as atomic inline boxes", () => {
    const inlineNodeViewRule = tiptapCss.match(
      /\.tiptapEditor span\[data-node-view-wrapper\]\s*\{[^}]*\}/,
    )?.[0];

    if (!inlineNodeViewRule) throw new Error("Inline node-view CSS rule was not found");

    const style = document.createElement("style");
    style.dataset.testTiptapCss = "";
    style.textContent = inlineNodeViewRule;
    document.head.append(style);

    const target = document.createElement("div");
    target.className = "tiptapEditor";
    document.body.append(target);

    const component = mount(StaticNodeViewWrapper, {
      props: { as: "span", nodeType: "mention" },
      target,
    });
    mounted.push(component);
    flushSync();

    const wrapper = target.querySelector<HTMLElement>("[data-node-view-wrapper]");

    if (!wrapper) throw new Error("Inline node-view wrapper was not rendered");
    expect(getComputedStyle(wrapper).display).toBe("inline-block");
    expect(getComputedStyle(wrapper).maxWidth).toBe("100%");
  });
});
