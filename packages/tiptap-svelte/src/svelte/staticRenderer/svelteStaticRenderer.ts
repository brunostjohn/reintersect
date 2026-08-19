import type { Extensions, JSONContent, MarkType, Node, NodeType } from "@tiptap/core";
import type { TiptapStaticRendererOptions } from "@tiptap/static-renderer";
import type { PresetConfig } from "#svelte/editor/presets/index.ts";
import { createRender } from "@humanspeak/svelte-render";
import { renderToElement, TiptapStaticRenderer } from "@tiptap/static-renderer";
import { Document } from "./components";
import { domOutputSpecToComponent } from "./domOutputSpecRenderer";
import { escapeHtml } from "./htmlSerialization";
import { interactiveMarkRenderers } from "./interactiveMarkRenderers";
import { interactiveNodeRenderers } from "./interactiveNodeRenderers";
import {
  createHtmlComponent,
  planRenderSegments,
  type SvelteRenderConfig,
  sanitizeRenderConfigs,
} from "./renderSegments";

export function renderJSONContentToSvelteComponent<
  TMarkType extends { type: any } = MarkType,
  TNodeType extends {
    content?: { forEach: (cb: (node: TNodeType) => void) => void };
    marks?: readonly TMarkType[];
    type: string | { name: string };
  } = NodeType,
>(options: TiptapStaticRendererOptions<SvelteRenderConfig, TMarkType, TNodeType>) {
  return TiptapStaticRenderer<SvelteRenderConfig, TMarkType, TNodeType>(
    // @ts-expect-error - this renderer accepts Svelte render configs at runtime.
    ({ component, props }) => component(props),
    options,
  );
}

interface RenderToSvelteComponentOptions {
  content: Node | JSONContent;
  extensions: Extensions;
  options?: PresetConfig;
}

interface NodeOptions {
  node: Record<string, any>;
}

export const renderToSvelteComponent = ({
  content,
  extensions,
  options,
}: RenderToSvelteComponentOptions) =>
  renderToElement<SvelteRenderConfig>({
    renderer: renderJSONContentToSvelteComponent,
    domOutputSpecToElement: domOutputSpecToComponent,
    mapDefinedTypes: {
      doc: (context) => {
        const configs = sanitizeRenderConfigs(context.children);
        const { collapsedChildren, fullHtml, hasComponent } = planRenderSegments(configs);

        if (!hasComponent) {
          return createHtmlComponent(fullHtml);
        }

        return createRender(Document).slot(...collapsedChildren);
      },
      text: ({ node }: NodeOptions) => escapeHtml(node.text ?? ""),
      ...interactiveNodeRenderers,
    },
    content,
    extensions,
    // @ts-expect-error - static-renderer accepts runtime-specific renderer options.
    options: { ...options, markMapping: interactiveMarkRenderers },
  });
