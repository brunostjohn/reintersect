import type { Extensions, JSONContent } from "@tiptap/core";
import type { Schema } from "@tiptap/pm/model";
import type { PresetConfig, PresetType } from "#svelte/editor/presets/index.ts";
import { getSchema } from "@tiptap/core";
import { Node } from "@tiptap/pm/model";
import {
  type NodeProps,
  renderJSONContentToString,
  renderToElement,
  serializeChildrenToHTMLString,
} from "@tiptap/static-renderer";
import { BROWSER } from "esm-env";
import { getReadOnlyPresetExtensions } from "#svelte/readOnlyPresets/presets.ts";
import { domOutputSpecToHTML } from "./domOutputSpecToHTML";
import { escapeHtml } from "./htmlSerialization";
import { paragraphOutputSpec, pmInlineChildren } from "./jumboParagraph";

const HTML_CACHE_LIMIT = 1024;

type RenderDocument = (context: { content: Node }) => string;

interface CachedRenderer {
  render: RenderDocument;
  schema: Schema;
  extensions: Extensions;
}

export interface ReadOnlyRendererOptions {
  type: PresetType;
  config: PresetConfig;
}

interface RendererOptions extends ReadOnlyRendererOptions {
  configKey: string;
}

interface RenderHTMLOptions extends RendererOptions {
  content: JSONContent;
}

const htmlRenderOptions = {
  nodeMapping: {
    paragraph: ({ node, children }: NodeProps<Node, string | string[]>) =>
      domOutputSpecToHTML(paragraphOutputSpec(pmInlineChildren(node)))(children),
  },
};

const htmlDefinedTypes = {
  doc: ({ children }: NodeProps<Node, string | string[]>) =>
    serializeChildrenToHTMLString(children),
  text: ({ node }: NodeProps<Node, string | string[]>) => escapeHtml(node.text ?? ""),
};

const renderers = new Map<string, CachedRenderer>();
const htmlCache = new Map<string, string>();

const rendererFor = ({ type, config, configKey }: RendererOptions) => {
  const key = `${type}|${configKey}`;
  const existing = renderers.get(key);
  if (existing) return existing;

  const extensions = getReadOnlyPresetExtensions(type, config);
  const schema = getSchema(extensions);
  const renders: RenderDocument[] = [];
  renderToElement<string>({
    renderer: (options) => {
      const render = renderJSONContentToString(options);
      renders.push(render);

      return render;
    },
    domOutputSpecToElement: domOutputSpecToHTML,
    mapDefinedTypes: htmlDefinedTypes,
    content: schema.topNodeType.create(),
    extensions,
    options: htmlRenderOptions,
  });
  const [render] = renders;
  if (render === undefined) throw new Error("Static renderer did not build a document renderer");

  const renderer: CachedRenderer = { render, schema, extensions };
  renderers.set(key, renderer);

  return renderer;
};

export const readOnlyRendererFor = ({ type, config }: ReadOnlyRendererOptions) =>
  rendererFor({ type, config, configKey: JSON.stringify(config) });

const renderHTML = ({ content, ...options }: RenderHTMLOptions) => {
  const { render, schema } = rendererFor(options);

  return render({ content: Node.fromJSON(schema, content) });
};

export interface RenderContentHTMLOptions {
  content: JSONContent;
  type: PresetType;
  config: PresetConfig;
}

export interface RenderStaticHTMLOptions extends RenderContentHTMLOptions {
  memoKey: string;
}

export const renderContentHTML = ({ content, type, config }: RenderContentHTMLOptions) =>
  renderHTML({ content, type, config, configKey: JSON.stringify(config) });

export const renderStaticHTML = ({
  content,
  type,
  config,
  memoKey,
}: RenderStaticHTMLOptions): string => {
  const configKey = JSON.stringify(config);
  if (!BROWSER) return renderHTML({ content, type, config, configKey });

  const htmlKey = `${type}|${memoKey}|${configKey}`;
  const cached = htmlCache.get(htmlKey);
  if (cached !== undefined) {
    htmlCache.delete(htmlKey);
    htmlCache.set(htmlKey, cached);
    return cached;
  }

  const html = renderHTML({ content, type, config, configKey });
  htmlCache.set(htmlKey, html);
  if (htmlCache.size > HTML_CACHE_LIMIT) {
    const oldest = htmlCache.keys().next().value;
    if (oldest !== undefined) htmlCache.delete(oldest);
  }

  return html;
};
