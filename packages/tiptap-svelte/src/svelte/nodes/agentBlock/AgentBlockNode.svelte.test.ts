// @vitest-environment jsdom

import type { AgentBlockAdapter } from "./adapter.ts";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { m } from "@reintersect/copy/messages";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildClipboardPayload } from "#svelte/staticRenderer/copyCanonicalizer.ts";
import AgentBlockBodyStub from "./AgentBlockBodyStub.test.svelte";
import AgentBlockNode from "./AgentBlockNode.svelte";

const uiStubs = vi.hoisted(() => {
  const create = async () => ({
    ReintersectMark: (await import("#svelte/nodes/externalReference/Primitive.test.svelte"))
      .default,
  });
  const cache: { stubs?: Promise<Awaited<ReturnType<typeof create>>> } = {};

  return () => (cache.stubs ??= Promise.resolve(create()));
});

vi.mock("@reintersect/ui/components/ReintersectMark", async () => ({
  default: (await uiStubs()).ReintersectMark,
}));

const AGENT_BLOCK_ADAPTER_KEY = Symbol.for("@reintersect/tiptap/agent-block-adapter");
const RICH_CONTENT_INTERACTIVE_KEY = Symbol.for("@reintersect/tiptap/rich-content-interactive");

const STUB_ADAPTER: AgentBlockAdapter = {
  Run: AgentBlockBodyStub,
  Decision: AgentBlockBodyStub,
  Chat: AgentBlockBodyStub,
};

const tiptapCss = readFileSync(join(process.cwd(), "src/svelte/staticRenderer/tiptap.css"), "utf8");

const mounted: Array<ReturnType<typeof mount>> = [];

interface RenderOptions {
  target: HTMLElement;
  props: { kind?: unknown; id?: unknown };
  adapter?: AgentBlockAdapter;
  interactive?: { current: boolean };
}

const render = ({ target, props, adapter, interactive = { current: true } }: RenderOptions) => {
  mounted.push(
    mount(AgentBlockNode, {
      target,
      props,
      context: new Map<symbol, unknown>([
        [RICH_CONTENT_INTERACTIVE_KEY, interactive],
        ...(adapter ? [[AGENT_BLOCK_ADAPTER_KEY, adapter] as const] : []),
      ]),
    }),
  );
  flushSync();
};

const renderedDocument = (before: string) => {
  const container = document.createElement("div");
  container.innerHTML = `<div class="tiptapEditor read-only"><div>${before}<div data-node-view-wrapper=""></div></div></div>`;
  document.body.append(container);
  const editor = container.querySelector<HTMLElement>(".tiptapEditor");
  const wrapper = container.querySelector<HTMLElement>("[data-node-view-wrapper]");
  if (!(editor && wrapper)) throw new Error("document fixture failed to mount");

  return { container, editor, wrapper };
};

const injectAgentBlockCss = () => {
  const rules = tiptapCss.match(/\.tiptapEditor[^{]*\.agent-block\s*\{[^}]*\}/g) ?? [];
  if (rules.length !== 3) throw new Error("Agent block CSS rules were not found");

  const style = document.createElement("style");
  style.dataset.testAgentBlockCss = "";
  style.textContent = rules.join("\n");
  document.head.append(style);
};

const blockMargins = (root: ParentNode) => {
  const block = root.querySelector<HTMLElement>(".agent-block");
  if (!block) throw new Error("agent block was not rendered");
  const style = getComputedStyle(block);

  return { top: Number.parseFloat(style.marginTop), bottom: Number.parseFloat(style.marginBottom) };
};

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
  document.head.querySelector("[data-test-agent-block-css]")?.remove();
});

describe("AgentBlockNode", () => {
  it.each([
    ["run", m.editor_agent_block_run_fallback()],
    ["decision", m.editor_agent_block_decision_fallback()],
    ["chat", m.editor_agent_block_chat_fallback()],
  ] as const)("renders the %s fallback without an adapter", (kind, message) => {
    render({ target: document.body, props: { kind, id: "target-1" } });
    const frame = document.querySelector<HTMLElement>('[data-type="agentBlock"]');

    expect(frame?.dataset.kind).toBe(kind);
    expect(frame?.dataset.id).toBe("target-1");
    expect(frame?.hasAttribute("data-rei-copy-ignore")).toBe(true);
    expect(frame?.hasAttribute("data-anchor-skip")).toBe(true);
    expect(frame?.textContent?.trim()).toBe(message);
  });

  it.each([
    ["run", m.editor_agent_block_run_fallback()],
    ["chat", m.editor_agent_block_chat_fallback()],
  ] as const)("renders the adapter body for a %s block", (kind, fallback) => {
    render({ target: document.body, props: { kind, id: "block-1" }, adapter: STUB_ADAPTER });
    const body = document.querySelector<HTMLElement>('[data-testid="agent-block-body"]');

    expect(body?.dataset.bodyId).toBe("block-1");
    expect(body?.dataset.live).toBe("true");
    expect(document.body.textContent).not.toContain(fallback);
  });

  it.each([
    { kind: "run", adapter: STUB_ADAPTER, bordered: false },
    { kind: "decision", adapter: STUB_ADAPTER, bordered: true },
    { kind: "chat", adapter: STUB_ADAPTER, bordered: true },
    { kind: "run", adapter: undefined, bordered: true },
  ])("frames a $kind block bordered: $bordered", ({ kind, adapter, bordered }) => {
    render({ target: document.body, props: { kind, id: "target-1" }, adapter });
    const frame = document.querySelector<HTMLElement>('[data-type="agentBlock"]');

    expect(frame?.classList.contains("agent-block")).toBe(true);
    expect(frame?.classList.contains("border")).toBe(bordered);
    expect(frame?.classList.contains("overflow-hidden")).toBe(bordered);
    expect(frame?.hasAttribute("data-rei-copy-ignore")).toBe(true);
    expect(frame?.hasAttribute("data-anchor-skip")).toBe(true);
  });

  it("keeps the same body node when the row turns live", () => {
    const interactive = $state({ current: false });
    render({
      target: document.body,
      props: { kind: "run", id: "run-1" },
      adapter: STUB_ADAPTER,
      interactive,
    });
    const frame = document.querySelector('[data-type="agentBlock"]');
    const body = document.querySelector<HTMLElement>('[data-testid="agent-block-body"]');

    expect(body?.dataset.live).toBe("false");

    interactive.current = true;
    flushSync();

    expect(document.querySelector('[data-type="agentBlock"]')).toBe(frame);
    expect(document.querySelector('[data-testid="agent-block-body"]')).toBe(body);
    expect(body?.dataset.live).toBe("true");
  });

  it.each([
    { kind: "task", id: "run-1" },
    { kind: "run", id: "" },
    { kind: "decision", id: "   " },
    { kind: null, id: null },
  ])("renders nothing for attrs that do not decode: %o", (props) => {
    render({ target: document.body, props, adapter: STUB_ADAPTER });

    expect(document.body.querySelector("[data-type]")).toBeNull();
    expect(document.body.textContent?.trim()).toBe("");
  });

  it("stays out of copied text", () => {
    const { container, editor, wrapper } = renderedDocument("<p>Before</p>");
    wrapper.insertAdjacentHTML("afterend", "<p>After</p>");
    render({ target: wrapper, props: { kind: "decision", id: "decision-run-1" } });
    const range = document.createRange();
    range.selectNodeContents(editor);

    const payload = buildClipboardPayload({ ranges: [range], container, plainText: "" });

    expect(payload?.html).not.toContain("agentBlock");
    expect(payload?.text).toContain("Before");
    expect(payload?.text).toContain("After");
    expect(payload?.text).not.toContain(m.editor_agent_block_decision_fallback());
  });

  it("sits flush when the block is the only content", () => {
    injectAgentBlockCss();
    const { editor, wrapper } = renderedDocument("");
    render({ target: wrapper, props: { kind: "decision", id: "decision-run-1" } });

    expect(blockMargins(editor)).toEqual({ top: 0, bottom: 0 });
  });

  it("keeps a 12px gap after a paragraph", () => {
    injectAgentBlockCss();
    const { editor, wrapper } = renderedDocument("<p>Starting a run.</p>");
    render({ target: wrapper, props: { kind: "run", id: "run-1" } });

    expect(blockMargins(editor)).toEqual({ top: 12, bottom: 0 });
  });
});
