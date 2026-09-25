import type { Extensions, JSONContent } from "@tiptap/core";
import type { Schema } from "@tiptap/pm/model";
import type { Contexts } from "#lib/svelte/index.ts";
import { getSchema } from "@tiptap/core";
import { Node } from "@tiptap/pm/model";
import {
  domOutputSpecToHTMLString,
  type NodeProps,
  renderToHTMLString,
} from "@tiptap/static-renderer";
import {
  getPresetExtensions,
  type PresetConfig,
  type PresetType,
} from "#svelte/editor/presets/index.ts";
import { paragraphOutputSpec, pmInlineChildren } from "./jumboParagraph";

const HTML_CACHE_LIMIT = 1024;

interface CachedRenderer {
  extensions: Extensions;
  schema: Schema;
}

const htmlRenderOptions = {
  nodeMapping: {
    paragraph: ({ node, children }: NodeProps<Node, string | string[]>) =>
      domOutputSpecToHTMLString(paragraphOutputSpec(pmInlineChildren(node)))(children),
  },
};

const renderers = new Map<string, CachedRenderer>();
const htmlCache = new Map<string, string>();

const rendererFor = (options: {
  type: PresetType;
  config: PresetConfig;
  configKey: string;
  contexts: Contexts;
}) => {
  const key = `${options.type}|${options.configKey}`;
  const existing = renderers.get(key);
  if (existing) return existing;

  const extensions = getPresetExtensions(options.type, options.contexts, options.config);
  const renderer: CachedRenderer = { extensions, schema: getSchema(extensions) };
  renderers.set(key, renderer);

  return renderer;
};

export interface RenderStaticHTMLOptions {
  content: JSONContent;
  type: PresetType;
  config: PresetConfig;
  contexts: Contexts;
  memoKey: string;
}

export const renderStaticHTML = ({
  content,
  type,
  config,
  contexts,
  memoKey,
}: RenderStaticHTMLOptions): string => {
  const configKey = JSON.stringify(config);
  const htmlKey = `${type}|${memoKey}|${configKey}`;

  const cached = htmlCache.get(htmlKey);
  if (cached !== undefined) {
    htmlCache.delete(htmlKey);
    htmlCache.set(htmlKey, cached);
    return cached;
  }

  const { extensions, schema } = rendererFor({ type, config, configKey, contexts });
  const html = renderToHTMLString({
    content: Node.fromJSON(schema, content),
    extensions,
    options: htmlRenderOptions,
  });

  htmlCache.set(htmlKey, html);
  if (htmlCache.size > HTML_CACHE_LIMIT) {
    const oldest = htmlCache.keys().next().value;
    if (oldest !== undefined) htmlCache.delete(oldest);
  }

  return html;
};
