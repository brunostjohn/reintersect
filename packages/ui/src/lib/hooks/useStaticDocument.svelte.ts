import { renderToHTMLString } from "@tiptap/static-renderer";
import type { JSONContent } from "@tiptap/core";
import {
  getExtensions,
  type ExtensionType,
  type ExtensionConfig,
} from "$lib/components/tiptap/extensions/extensions";

export interface StaticDocumentConfig {
  content: JSONContent;
  type: ExtensionType;
  config: ExtensionConfig;
}

export const useStaticDocument = (getConfig: () => StaticDocumentConfig) => {
  const html = $derived(() => {
    const { content, type, config } = getConfig();
    return renderToHTMLString({
      content,
      extensions: getExtensions(type, config),
    });
  });

  return {
    html,
  };
};
