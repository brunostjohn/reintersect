// @vitest-environment jsdom

import { ComponentRenderConfig } from "@humanspeak/svelte-render";
import { getBaseExtensions, STORY_GATE_MARK, STORY_NODE } from "@reintersect/tiptap/isomorphic";
import { getSchema } from "@tiptap/core";
import { assert, describe, expect, it, vi } from "vitest";
import AgentPromptNode from "#svelte/nodes/story/agentPrompt/AgentPromptNode.svelte";
import GateMarkNode from "#svelte/nodes/story/gate/GateMark.svelte";
import HiddenBlockNode from "#svelte/nodes/story/hidden/HiddenBlockNode.svelte";
import HiddenInlineNode from "#svelte/nodes/story/hidden/HiddenInlineNode.svelte";
import MessageRunNode from "#svelte/nodes/story/messageRun/MessageRunNode.svelte";
import PrivateSectionNode from "#svelte/nodes/story/privateSection/PrivateSectionNode.svelte";
import StoryChartNode from "#svelte/nodes/story/storyChart/StoryChartNode.svelte";
import StoryLiveNode from "#svelte/nodes/story/storyLive/StoryLiveNode.svelte";
import StoryRegionNode from "#svelte/nodes/story/storyRegion/StoryRegionNode.svelte";
import StoryTitleNode from "#svelte/nodes/story/storyTitle/StoryTitleNode.svelte";
import { RawHtml, StaticNodeViewWrapper } from "./components";
import { interactiveMarkRenderers } from "./interactiveMarkRenderers";
import { interactiveNodeRenderers } from "./interactiveNodeRenderers";

vi.mock("#svelte/nodes/story/agentPrompt/AgentPromptNode.svelte", () => ({ default: vi.fn() }));
vi.mock("#svelte/nodes/story/gate/GateMark.svelte", () => ({ default: vi.fn() }));
vi.mock("#svelte/nodes/story/hidden/HiddenBlockNode.svelte", () => ({ default: vi.fn() }));
vi.mock("#svelte/nodes/story/hidden/HiddenInlineNode.svelte", () => ({ default: vi.fn() }));
vi.mock("#svelte/nodes/story/messageRun/MessageRunNode.svelte", () => ({ default: vi.fn() }));
vi.mock("#svelte/nodes/story/privateSection/PrivateSectionNode.svelte", () => ({
  default: vi.fn(),
}));
vi.mock("#svelte/nodes/story/storyChart/StoryChartNode.svelte", () => ({ default: vi.fn() }));
vi.mock("#svelte/nodes/story/storyLive/StoryLiveNode.svelte", () => ({ default: vi.fn() }));
vi.mock("#svelte/nodes/story/storyRegion/StoryRegionNode.svelte", () => ({ default: vi.fn() }));
vi.mock("#svelte/nodes/story/storyTitle/StoryTitleNode.svelte", () => ({ default: vi.fn() }));
vi.mock("#svelte/marks/provenance/InteractiveProvenance.svelte", () => ({
  default: () => undefined,
}));

const schema = getSchema(getBaseExtensions({ type: "story" }));

const ANCHOR_ID = "abcdefghijklmnopqrstuv";
const GATE = "circle:team-design";

const MESSAGE_RUN_ATTRS = {
  blockId: "block-run",
  source: { kind: "circle", teamId: "team-design" },
  messageIds: ["message-1", "message-2"],
};

const CHART_ATTRS = {
  blockId: "block-chart",
  chart: {
    kind: "bar",
    title: "Signups per week",
    series: [{ name: "Signups", points: [{ label: "Mon", value: 4 }] }],
  },
  sources: [{ kind: "reply", ref: "reply-1", quote: "Signups doubled" }],
};

describe("story node renderers", () => {
  it.each([
    [STORY_NODE.region, { kind: "now" }, "div", StoryRegionNode, { kind: "now" }],
    [STORY_NODE.hiddenBlock, { id: ANCHOR_ID }, "div", HiddenBlockNode, undefined],
    [STORY_NODE.hiddenInline, { id: ANCHOR_ID }, "span", HiddenInlineNode, undefined],
    [STORY_NODE.live, { kind: "conversations" }, "div", StoryLiveNode, { kind: "conversations" }],
    [STORY_NODE.messageRun, MESSAGE_RUN_ATTRS, "div", MessageRunNode, { attrs: MESSAGE_RUN_ATTRS }],
    [
      STORY_NODE.chart,
      CHART_ATTRS,
      "div",
      StoryChartNode,
      { chart: CHART_ATTRS.chart, sources: CHART_ATTRS.sources },
    ],
  ] as const)(
    "wraps the %s atom in a non-editable node view",
    (name, attrs, as, component, props) => {
      const config = interactiveNodeRenderers[name]({ node: schema.node(name, attrs) });
      const [child] = config.children;

      expect(config.component).toBe(StaticNodeViewWrapper);
      expect(config.props).toEqual({ as, nodeType: name });
      expect(config.children).toHaveLength(1);
      assert(child instanceof ComponentRenderConfig);
      expect(child.component).toBe(component);
      expect(child.props).toEqual(props);
    },
  );

  it("renders the title through the shared title component with its text slotted", () => {
    const node = schema.node(STORY_NODE.title, { emoji: "🚀" }, [schema.text("Launch")]);
    const config = interactiveNodeRenderers[STORY_NODE.title]({ node, children: ["Launch"] });

    expect(config).toMatchObject({
      component: StoryTitleNode,
      props: { emoji: "🚀", empty: false },
      children: [{ component: RawHtml, props: { html: "Launch" } }],
    });
  });

  it("marks an empty title so the placeholder shows", () => {
    const config = interactiveNodeRenderers[STORY_NODE.title]({
      node: schema.node(STORY_NODE.title, { emoji: null }),
    });

    expect(config.props).toEqual({ emoji: null, empty: true });
    expect(config.children).toHaveLength(0);
  });

  it("renders a private section with its gate, block id and children", () => {
    const node = schema.node(STORY_NODE.privateSection, { gate: GATE, blockId: "block-1" }, [
      schema.node("paragraph", null, [schema.text("Only us")]),
    ]);
    const config = interactiveNodeRenderers[STORY_NODE.privateSection]({
      node,
      children: ["<p>Only us</p>"],
    });

    expect(config).toMatchObject({
      component: PrivateSectionNode,
      props: { gate: GATE, blockId: "block-1" },
      children: [{ component: RawHtml, props: { html: "<p>Only us</p>" } }],
    });
  });
});

describe("agent prompt renderer", () => {
  it("renders the prompt through the shared prompt component with its text slotted", () => {
    const node = schema.node(STORY_NODE.agentPrompt, { blockId: "prompt-1", state: "asked" }, [
      schema.text("Summarise the pricing debate"),
    ]);
    const config = interactiveNodeRenderers[STORY_NODE.agentPrompt]({
      node,
      children: ["Summarise the pricing debate"],
    });

    expect(config).toMatchObject({
      component: AgentPromptNode,
      props: { blockId: "prompt-1", state: "asked", empty: false },
      children: [{ component: RawHtml, props: { html: "Summarise the pricing debate" } }],
    });
  });

  it("marks an empty draft so the placeholder shows", () => {
    const config = interactiveNodeRenderers[STORY_NODE.agentPrompt]({
      node: schema.node(STORY_NODE.agentPrompt, { blockId: "prompt-1" }),
    });

    expect(config.props).toEqual({ blockId: "prompt-1", state: "draft", empty: true });
    expect(config.children).toHaveLength(0);
  });
});

describe("gate mark renderer", () => {
  const renderGate = (attrs: unknown) =>
    interactiveMarkRenderers[STORY_GATE_MARK]({
      mark: { type: STORY_GATE_MARK, attrs },
      children: "private words",
    });

  it("passes a decoded gate to the gate mark", () => {
    const config = renderGate({ gate: GATE });

    expect(config.component).toBe(GateMarkNode);
    expect(config.props?.gate).toBe(GATE);
    expect(config.children[0]).toMatchObject({ props: { html: "private words" } });
  });

  it.each([{ gate: "everyone" }, { gate: "pair:b:a" }, {}, null])(
    "withholds a malformed gate %o but keeps the text",
    (attrs) => {
      const config = renderGate(attrs);

      expect(config.component).toBe(GateMarkNode);
      expect(config.props?.gate).toBeNull();
      expect(config.children).toHaveLength(1);
    },
  );
});
