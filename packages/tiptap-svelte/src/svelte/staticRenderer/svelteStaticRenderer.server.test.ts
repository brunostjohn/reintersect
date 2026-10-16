import type { RenderConfig } from "@humanspeak/svelte-render";
import type { JSONContent } from "@tiptap/core";
import type { NodeRendererOptions, NodeRenderers } from "./types";
import { ComponentRenderConfig, createRender } from "@humanspeak/svelte-render";
import { getSchema, Node } from "@tiptap/core";
import { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { describe, expect, it, vi } from "vitest";
import CustomEmojiNode from "#svelte/nodes/customEmoji/CustomEmojiNode.svelte";
import { getReadOnlyPresetExtensions } from "#svelte/readOnlyPresets/presets.ts";
import { RawHtml } from "./components";
import { escapeHtml } from "./htmlSerialization";
import { interactiveNodeRenderers } from "./interactiveNodeRenderers";
import { renderToSvelteComponent } from "./svelteStaticRenderer";

const UiBadge = Node.create({
  name: "uiBadge",
  group: "inline",
  inline: true,
  atom: true,
  addAttributes: () => ({ label: { default: "" } }),
  renderHTML: ({ HTMLAttributes }) => ["span", { ...HTMLAttributes, "data-extension-badge": "" }],
});

const EXTENSIONS = [...getReadOnlyPresetExtensions("posts", { editable: false }), UiBadge];

const CONTENT: JSONContent = {
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [
        { type: "text", text: "Release " },
        { type: "uiBadge", attrs: { label: "Shipped" } },
        { type: "text", text: " " },
        { type: "customEmoji", attrs: { id: "emoji-1", name: "shipit" } },
      ],
    },
  ],
};

const badgeHtml = (label: string) => `<mark data-ui-badge="">${escapeHtml(label)}</mark>`;

const renderBadge = ({ node }: NodeRendererOptions) =>
  createRender(RawHtml, { html: badgeHtml(node.attrs.label) });

const BLOCK_UI_RENDERERS: NodeRenderers = { ...interactiveNodeRenderers, uiBadge: renderBadge };

const configsOf = (config: RenderConfig): ReadonlyArray<RenderConfig> =>
  config instanceof ComponentRenderConfig
    ? [config, ...config.children.flatMap(configsOf)]
    : [config];

const componentsOf = (config: RenderConfig) =>
  configsOf(config).flatMap((entry) =>
    entry instanceof ComponentRenderConfig ? [entry.component] : [],
  );

const htmlOf = (config: RenderConfig) =>
  configsOf(config)
    .flatMap((entry) =>
      entry instanceof ComponentRenderConfig && entry.component === RawHtml
        ? [String(entry.props?.html)]
        : [],
    )
    .join("");

describe("renderToSvelteComponent", () => {
  it("renders nodes through the interactive renderers by default", () => {
    const rendered = renderToSvelteComponent({ content: CONTENT, extensions: EXTENSIONS });

    expect(componentsOf(rendered)).toContain(CustomEmojiNode);
    expect(htmlOf(rendered)).toContain("data-extension-badge");
  });

  it("renders a node through the renderers it is given beside the interactive ones", () => {
    const rendered = renderToSvelteComponent({
      content: CONTENT,
      extensions: EXTENSIONS,
      nodeRenderers: BLOCK_UI_RENDERERS,
    });

    expect(componentsOf(rendered)).toContain(CustomEmojiNode);
    expect(htmlOf(rendered)).toContain(`Release ${badgeHtml("Shipped")}`);
    expect(htmlOf(rendered)).not.toContain("data-extension-badge");
  });

  it("renders a prebuilt ProseMirror node without rebuilding it", () => {
    const content = ProseMirrorNode.fromJSON(getSchema(EXTENSIONS), CONTENT);
    const uiBadge = vi.fn(renderBadge);

    const rendered = renderToSvelteComponent({
      content,
      extensions: EXTENSIONS,
      nodeRenderers: { ...BLOCK_UI_RENDERERS, uiBadge },
    });

    expect(uiBadge.mock.lastCall?.[0].node).toBe(content.child(0).child(1));
    expect(rendered).toStrictEqual(
      renderToSvelteComponent({
        content: CONTENT,
        extensions: EXTENSIONS,
        nodeRenderers: BLOCK_UI_RENDERERS,
      }),
    );
  });
});
