import type { Extensions, JSONContent, MarkType, NodeType } from "@tiptap/core";
import type { Mark as ProseMirrorMark, Node as ProseMirrorNode } from "@tiptap/pm/model";
import type { MarkProps, NodeProps, TiptapStaticRendererOptions } from "@tiptap/static-renderer";
import type { PresetConfig } from "#svelte/editor/presets/index.ts";
import type { NodeRenderers } from "./types";
import { createRender } from "@humanspeak/svelte-render";
import { renderToElement, TiptapStaticRenderer } from "@tiptap/static-renderer";
import { Document } from "./components";
import { domOutputSpecToComponent } from "./domOutputSpecRenderer";
import { withGateRuns } from "./gateRuns";
import { escapeHtml } from "./htmlSerialization";
import { interactiveMarkRenderers } from "./interactiveMarkRenderers";
import { interactiveNodeRenderers } from "./interactiveNodeRenderers";
import { paragraphOutputSpec, pmInlineChildren } from "./jumboParagraph";
import {
  createHtmlComponent,
  planRenderSegments,
  type SvelteRenderConfig,
  sanitizeRenderConfigs,
} from "./renderSegments";

const LINK_FREE_NODES = new Set(["mention", "externalReference"]);

const nodeTypeName = ({ type }: { type: string | { name: string } }) =>
  typeof type === "string" ? type : type.name;

export function renderJSONContentToSvelteComponent<
  TMarkType extends { type: any } = MarkType,
  TNodeType extends {
    content?: { forEach: (cb: (node: TNodeType) => void) => void };
    marks?: readonly TMarkType[];
    type: string | { name: string };
  } = NodeType,
>(options: TiptapStaticRendererOptions<SvelteRenderConfig, TMarkType, TNodeType>) {
  const { link } = options.markMapping;

  return TiptapStaticRenderer<SvelteRenderConfig, TMarkType, TNodeType>(
    // @ts-expect-error - this renderer accepts Svelte render configs at runtime.
    ({ component, props }) => component(props),
    {
      ...options,
      markMapping: {
        ...options.markMapping,
        ...(link && {
          link: (
            props: MarkProps<TMarkType, SvelteRenderConfig | SvelteRenderConfig[], TNodeType>,
          ) => {
            if (!LINK_FREE_NODES.has(nodeTypeName(props.node))) return link(props);

            const [chip, ...rest] = sanitizeRenderConfigs(props.children);

            return chip && rest.length === 0 ? chip : link(props);
          },
        }),
      },
    },
  );
}

interface RenderToSvelteComponentOptions {
  content: ProseMirrorNode | JSONContent;
  extensions: Extensions;
  nodeRenderers?: NodeRenderers;
  options?: PresetConfig;
}

interface NodeOptions {
  node: Record<string, any>;
}

const blockRenderers = {
  paragraph: ({
    node,
    children,
  }: NodeProps<ProseMirrorNode, SvelteRenderConfig | SvelteRenderConfig[]>) =>
    domOutputSpecToComponent(paragraphOutputSpec(pmInlineChildren(node)))(children),
};

export const renderToSvelteComponent = ({
  content,
  extensions,
  nodeRenderers = interactiveNodeRenderers,
  options,
}: RenderToSvelteComponentOptions) =>
  renderToElement<SvelteRenderConfig>({
    renderer: (rendererOptions) =>
      renderJSONContentToSvelteComponent<ProseMirrorMark, ProseMirrorNode>(
        withGateRuns(rendererOptions),
      ),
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
      ...blockRenderers,
      ...nodeRenderers,
    },
    content,
    extensions,
    // @ts-expect-error - static-renderer accepts runtime-specific renderer options.
    options: { ...options, markMapping: interactiveMarkRenderers },
  });
