import { ComponentRenderConfig, createRender } from "@humanspeak/svelte-render";
import { describe, expect, it } from "vitest";
import { ElementRenderer, RawHtml, SnippetRenderer } from "./components";
import { domOutputSpecToComponent } from "./domOutputSpecRenderer";

describe("domOutputSpecToComponent", () => {
  it("escapes string content", () => {
    expect(domOutputSpecToComponent("A < B & C")()).toBe("A &lt; B &amp; C");
  });

  it("renders static children inside an element", () => {
    expect(domOutputSpecToComponent(["p", {}])(["Hello"])).toBe("<p>Hello</p>");
  });

  it("renders literal children declared in the DOM output spec", () => {
    expect(domOutputSpecToComponent(["span", {}, "@Fabia"])()).toBe("<span>@Fabia</span>");
  });

  it("renders DOM output specs without attrs", () => {
    expect(domOutputSpecToComponent(["span", "Hello"])()).toBe("<span>Hello</span>");
  });

  it("inserts rendered children at content holes", () => {
    expect(domOutputSpecToComponent(["p", {}, "before ", 0, " after"])(["child"])).toBe(
      "<p>before child after</p>",
    );
  });

  it("inserts rendered children at explicit content holes", () => {
    expect(domOutputSpecToComponent(["p", {}, 0])(["child"])).toBe("<p>child</p>");
  });

  it("renders nested DOM output specs", () => {
    expect(domOutputSpecToComponent(["pre", ["code", 0]])(["const x = 1;"])).toBe(
      "<pre><code>const x = 1;</code></pre>",
    );
  });

  it("renders nested DOM output specs with attrs", () => {
    expect(domOutputSpecToComponent(["pre", {}, ["code", { class: "lang-ts" }, 0]])(["x"])).toBe(
      '<pre><code class="lang-ts">x</code></pre>',
    );
  });

  it("keeps children out of nested specs without a content hole", () => {
    const table = [
      "div",
      { class: "tableWrapper" },
      [
        "table",
        {},
        ["colgroup", {}, ["col", { style: "min-width: 64px" }], ["col", {}]],
        ["tbody", 0],
      ],
    ] as const;

    expect(domOutputSpecToComponent(table)(["<tr><td>A</td><td>B</td></tr>"])).toBe(
      '<div class="tableWrapper"><table><colgroup><col style="min-width: 64px"><col></colgroup>' +
        "<tbody><tr><td>A</td><td>B</td></tr></tbody></table></div>",
    );
  });

  it("preserves mixed static and component child order", () => {
    const component = createRender(RawHtml, { html: "<strong>Component</strong>" });
    const rendered = domOutputSpecToComponent(["p", {}, "before", 0, "after"])([component]);

    expect(rendered).toBeInstanceOf(ComponentRenderConfig);
    expect((rendered as ComponentRenderConfig).component).toBe(ElementRenderer);
    expect((rendered as ComponentRenderConfig).children).toHaveLength(3);
    expect(
      ((rendered as ComponentRenderConfig).children[0] as ComponentRenderConfig).props,
    ).toEqual({
      html: "before",
    });
    expect((rendered as ComponentRenderConfig).children[1]).toBe(component);
    expect(
      ((rendered as ComponentRenderConfig).children[2] as ComponentRenderConfig).props,
    ).toEqual({
      html: "after",
    });
  });

  it("uses the append-only mixed path when static HTML does not follow a component", () => {
    const component = createRender(RawHtml, { html: "<strong>Component</strong>" });
    const rendered = domOutputSpecToComponent(["p", {}, "before", 0])([component]);

    expect(rendered).toBeInstanceOf(ComponentRenderConfig);
    expect((rendered as ComponentRenderConfig).component).toBe(SnippetRenderer);
    expect((rendered as ComponentRenderConfig).children).toHaveLength(0);
  });

  it("uses the ordered mixed path when static HTML follows a component", () => {
    const component = createRender(RawHtml, { html: "<strong>Component</strong>" });
    const rendered = domOutputSpecToComponent(["p", {}, "before", 0, "after"])([component]);

    expect(rendered).toBeInstanceOf(ComponentRenderConfig);
    expect((rendered as ComponentRenderConfig).component).toBe(ElementRenderer);
  });

  it("passes normalized attrs to mixed component rendering", () => {
    const component = createRender(RawHtml, { html: "Component" });
    const rendered = domOutputSpecToComponent([
      "span",
      { key: "internal", style: "font-size: 12px" },
      0,
      "after",
    ])([component]);

    expect(rendered).toBeInstanceOf(ComponentRenderConfig);
    expect((rendered as ComponentRenderConfig).props).toEqual({
      attrs: { style: "font-size: 12px" },
      tag: "span",
    });
  });

  it("escapes literal children declared in the DOM output spec", () => {
    expect(domOutputSpecToComponent(["span", {}, "<unsafe & text>"])()).toBe(
      "<span>&lt;unsafe &amp; text&gt;</span>",
    );
  });

  it("escapes serialized attribute values", () => {
    expect(
      domOutputSpecToComponent(["a", { href: "/x?y=1&z=2", title: 'say "hi"' }])(["Link"]),
    ).toBe('<a href="/x?y=1&amp;z=2" title="say &quot;hi&quot;">Link</a>');
  });

  it("omits internal key attributes", () => {
    expect(domOutputSpecToComponent(["span", { class: "label", key: "internal" }])(["Text"])).toBe(
      '<span class="label">Text</span>',
    );
  });

  it("serializes style string attributes as CSS", () => {
    expect(domOutputSpecToComponent(["span", { style: "font-size: 12px" }])(["Text"])).toBe(
      '<span style="font-size: 12px">Text</span>',
    );
  });

  it("serializes void elements without closing tags", () => {
    expect(domOutputSpecToComponent(["br"])()).toBe("<br>");
    expect(domOutputSpecToComponent(["img", { src: "/image.png", alt: "Image" }])()).toBe(
      '<img src="/image.png" alt="Image">',
    );
  });

  it("concatenates sibling block children without separator whitespace", () => {
    // Whitespace here would render as phantom lines under the ProseMirror
    // class's white-space: break-spaces (see renderSegments.ts).
    expect(domOutputSpecToComponent(["ul", {}])(["<li>one</li>", "<li>two</li>"])).toBe(
      "<ul><li>one</li><li>two</li></ul>",
    );
  });
});
