// @vitest-environment jsdom

import type { Component } from "svelte";
import { createMarkBase } from "@reintersect/tiptap/lib";
import { Editor, type MarkViewProps } from "@tiptap/core";
import { StarterKit } from "@tiptap/starter-kit";
import { afterEach, describe, expect, it } from "vitest";
import { createSvelteMark } from "./createSvelteMark";
import MarkViewBareProbe from "./MarkViewBareProbe.test.svelte";
import MarkViewProbe, { PROBE_CONTEXT } from "./MarkViewProbe.test.svelte";

const ProbeBase = createMarkBase({
  name: "probe",
  addAttributes: () => ({ tone: { default: "calm" } }),
  parseHTML: () => [{ tag: "span[data-probe]" }],
  renderHTML: ({ HTMLAttributes }) => ["span", { ...HTMLAttributes, "data-probe": "" }, 0],
  renderMarkdown: (node, helpers) => helpers.renderChildren(node),
});

const probeMark = (component: Component<MarkViewProps>) =>
  createSvelteMark(ProbeBase)({
    component,
    addOptions() {
      return { ...this.parent?.(), contexts: new Map() };
    },
  }).configure({ contexts: new Map([[PROBE_CONTEXT, "host"]]) });

const editors: Editor[] = [];

const createEditor = (component: Component<MarkViewProps>) => {
  const editor = new Editor({
    element: document.createElement("div"),
    extensions: [StarterKit, probeMark(component)],
    content: '<p>before <span data-probe="">marked</span> after</p>',
  });

  editors.push(editor);

  return editor;
};

const markDom = (editor: Editor) => {
  const dom = editor.view.dom.querySelector<HTMLElement>(".mark-probe");
  if (!dom) throw new Error("Missing the probe mark view");

  return dom;
};

afterEach(() => {
  for (const editor of editors.splice(0)) {
    editor.destroy();
  }
});

describe("SvelteMarkView", () => {
  it("mounts an inline element as dom with the content inside it", () => {
    const editor = createEditor(MarkViewProbe);
    const dom = markDom(editor);
    const hole = dom.querySelector("[data-mark-view-content]");

    expect(dom.tagName).toBe("SPAN");
    expect(dom.parentElement?.tagName).toBe("P");
    expect(dom.querySelector(".probe-chrome")?.getAttribute("data-probe-tone")).toBe("calm");
    expect(hole?.firstElementChild?.tagName).toBe("SPAN");
    expect(hole?.firstElementChild?.textContent).toBe("marked");
    expect(editor.view.dom.querySelector("p div")).toBeNull();
  });

  it("keeps edits inside the mark flowing through the content element", () => {
    const editor = createEditor(MarkViewProbe);
    const markedEnd = editor.state.doc.textContent.indexOf(" after") + 1;

    editor.commands.insertContentAt(markedEnd, "!");

    expect(
      markDom(editor).querySelector("[data-mark-view-content]")?.textContent?.endsWith("marked!"),
    ).toBe(true);
    expect(editor.getJSON().content?.[0]?.content?.[1]).toMatchObject({
      text: "marked!",
      marks: [{ type: "probe", attrs: { tone: "calm" } }],
    });
  });

  it("forwards the configured contexts to the component", () => {
    const editor = createEditor(MarkViewProbe);

    expect(markDom(editor).querySelector(".probe-chrome")?.getAttribute("data-probe-host")).toBe(
      "host",
    );
  });

  it("falls back to placing the content inside dom when the component has no hole", () => {
    const editor = createEditor(MarkViewBareProbe);
    const dom = markDom(editor);

    expect(dom.tagName).toBe("SPAN");
    expect(dom.querySelector(".probe-bare")).not.toBeNull();
    expect(dom.lastElementChild?.tagName).toBe("SPAN");
    expect(dom.lastElementChild?.textContent).toBe("marked");
  });
});
