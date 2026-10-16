// @vitest-environment jsdom

import type { ComponentProps } from "svelte";
import type { IntegrationBlockRow } from "#svelte/nodes/blockUi/context/index.ts";
import { m } from "@reintersect/copy/messages";
import { documentNode, makeIntegrationBlockNode } from "@reintersect/tiptap/isomorphic";
import { Editor } from "@tiptap/core";
import { StarterKit } from "@tiptap/starter-kit";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { settledQuery } from "#svelte/adapters/reactiveQuery.ts";
import IntegrationBlockStoryHarness from "#svelte/nodes/integrationBlock/stories/IntegrationBlockStoryHarness.svelte";
import { DEPLOY_ATTRS, DEPLOY_TREE } from "#svelte/nodes/integrationBlock/stories/storyBlocks.ts";
import { IntegrationBlock } from "./extension.ts";
import { stopsIntegrationBlockEvent } from "./frame.ts";

vi.mock("@reintersect/ui", async () => {
  const bits = await import("bits-ui");
  const { default: Part } = await import("#svelte/nodes/externalReference/Primitive.test.svelte");
  const { default: InputStub } = await import(
    "#svelte/nodes/blockUi/interactive/InputStub.test.svelte"
  );

  return {
    AlertDialog: { ...bits.AlertDialog, Header: Part, Footer: Part },
    buttonVariants: () => "",
    COMPACT_MENU_CONTENT_CLASS: "",
    Command: bits.Command,
    Input: InputStub,
    Switch: bits.Switch.Root,
    Tabs: bits.Tabs,
    Textarea: InputStub,
  };
});
vi.mock("#svelte/nodes/blockUi/data/chart/Chart.svelte", () => ({ default: vi.fn() }));

const DATA_ADAPTER_KEY = Symbol.for("@reintersect/tiptap/integration-block-data-adapter");

const mounted: Array<ReturnType<typeof mount>> = [];
const editors: Array<Editor> = [];

const show = (props: ComponentProps<typeof IntegrationBlockStoryHarness>) => {
  mounted.push(mount(IntegrationBlockStoryHarness, { target: document.body, props }));
  flushSync();
};

const buttonNamed = (name: string) =>
  [...document.querySelectorAll("button")].find((element) => element.textContent?.trim() === name);

const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

const keydown = (target: Element, key: string) =>
  target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));

beforeAll(() => {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: (media: string) => ({
      media,
      matches: false,
      onchange: null,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      dispatchEvent: () => false,
    }),
  });
});

afterEach(() => {
  for (const component of mounted.splice(0)) unmount(component);
  for (const editor of editors.splice(0)) editor.destroy();
  document.body.innerHTML = "";
});

describe("integration block events", () => {
  it("claims every non-drag event that starts inside the block frame", () => {
    document.body.innerHTML =
      '<p id="outside">Text</p><div data-integration-block><button><svg><path id="glyph"></path></svg></button></div>';
    const glyph = document.getElementById("glyph");
    const outside = document.getElementById("outside");

    expect(stopsIntegrationBlockEvent(new Event("mousedown"))).toBe(false);
    for (const type of ["mousedown", "keydown", "paste", "input"]) {
      const event = new Event(type, { bubbles: true });

      glyph?.dispatchEvent(event);
      expect(stopsIntegrationBlockEvent(event)).toBe(true);
    }
    for (const type of ["dragstart", "drop"]) {
      const event = new Event(type, { bubbles: true });

      glyph?.dispatchEvent(event);
      expect(stopsIntegrationBlockEvent(event)).toBe(false);
    }

    const event = new Event("mousedown", { bubbles: true });

    outside?.dispatchEvent(event);
    expect(stopsIntegrationBlockEvent(event)).toBe(false);
  });

  it("keeps Enter, Escape and composition inside the block", () => {
    const keys: Array<string> = [];
    const compositions = vi.fn();
    const recordKey = (event: KeyboardEvent) => keys.push(event.key);

    document.addEventListener("keydown", recordKey);
    document.addEventListener("compositionstart", compositions);
    show({});

    const button = buttonNamed("Roll back");

    expect(button).toBeDefined();
    for (const key of ["Enter", "Escape", "a"]) if (button) keydown(button, key);
    button?.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));

    expect(keys).toEqual(["a"]);
    expect(compositions).not.toHaveBeenCalled();
    document.removeEventListener("keydown", recordKey);
    document.removeEventListener("compositionstart", compositions);
  });
});

describe("integration block final lock", () => {
  it("reopens a closed block for someone who may reopen it", () => {
    const onReopen = vi.fn();

    show({ final: true, reopenable: true, canReopen: true, onReopen });
    buttonNamed(m.integration_blocks_reopen())?.click();
    flushSync();

    expect(onReopen).toHaveBeenCalledWith(DEPLOY_ATTRS.blockId);
    expect(document.body.textContent).not.toContain(m.common_labels_state_closed());
  });

  it("keeps the block closed without a reopen control for everyone else", () => {
    show({ final: true, reopenable: true, canReopen: false });

    expect(document.body.textContent).toContain(m.common_labels_state_closed());
    expect(buttonNamed(m.integration_blocks_reopen())).toBeUndefined();
  });
});

describe("integration block refresh on view", () => {
  it.each([
    ["an interactive host", "interactive", 1],
    ["a block being edited", "editing", 1],
    ["a share page", "static", 0],
  ] as const)("asks %s to refresh a stale block %i time(s)", async (_, host, times) => {
    const onRefresh = vi.fn();

    show({ host, staleAfter: Date.now() - 1000, onRefresh });
    await settle();

    expect(onRefresh.mock.calls).toEqual(
      Array.from({ length: times }, () => [DEPLOY_ATTRS.blockId]),
    );
  });

  it("leaves closed blocks and fresh blocks alone", async () => {
    const onRefresh = vi.fn();

    show({ final: true, staleAfter: Date.now() - 1000, onRefresh });
    show({ staleAfter: Date.now() + 60_000, onRefresh });
    await settle();

    expect(onRefresh).not.toHaveBeenCalled();
  });
});

describe("integration block node view", () => {
  const row: IntegrationBlockRow = {
    id: DEPLOY_ATTRS.blockId,
    revision: 1,
    final: false,
    tree: DEPLOY_TREE,
    summary: DEPLOY_ATTRS.summary,
    reopenable: false,
    canReopen: false,
    audienceSlots: [],
    staleAfter: null,
  };

  const mountEditor = () => {
    const element = document.createElement("div");
    const contexts = new Map<unknown, unknown>([
      [
        DATA_ADAPTER_KEY,
        {
          viewer: undefined,
          useBlock: () => settledQuery(row),
          useViewerValues: () => settledQuery([]),
          useTallies: () => settledQuery([]),
        },
      ],
    ]);
    const editor = new Editor({
      element,
      extensions: [StarterKit, IntegrationBlock.configure({ contexts })],
      content: documentNode([makeIntegrationBlockNode(DEPLOY_ATTRS)]),
    });

    document.body.append(element);
    editors.push(editor);
    flushSync();

    return { editor, element };
  };

  it("renders the block inside a post and keeps it out of the editor's hands", () => {
    const { editor, element } = mountEditor();
    const frame = element.querySelector(".ProseMirror [data-integration-block]");
    const before = editor.getJSON();

    expect(frame?.textContent).toContain("Deploy web v2.4.0");
    expect(frame?.textContent).toContain(m.integration_blocks_reason_editing());
    if (frame) keydown(frame.querySelector("button") ?? frame, "Enter");
    expect(editor.getJSON()).toEqual(before);
  });
});
