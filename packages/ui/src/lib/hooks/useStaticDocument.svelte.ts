import { renderToHTMLString } from "@tiptap/static-renderer";
import type { JSONContent } from "@tiptap/core";
import {
  getExtensions,
  type ExtensionType,
  type ExtensionConfig,
} from "$lib/components/tiptap/extensions/extensions";
import type { Contexts } from "$lib/components/tiptap/context";

export interface StaticDocumentConfig {
  content: JSONContent;
  type: ExtensionType;
  config: ExtensionConfig;
  contexts: Contexts;
}

export const useStaticDocument = (getConfig: () => StaticDocumentConfig) => {
  const html = $derived(() => {
    const { content, type, config, contexts } = getConfig();
    if (!content) return "";
    return renderToHTMLString({
      content,
      extensions: getExtensions(type, contexts, config),
    });
  });

  return {
    html,
  };
};
