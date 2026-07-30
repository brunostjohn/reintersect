import type { JSONContent } from "@tiptap/core";
import type { TiptapContentType } from "#isomorphic/index.ts";
import type { ClipboardPayload } from "./clipboard";
import { generateHTML, generateText } from "@tiptap/core";
import { getBaseExtensions, REI_CLIPBOARD_ORIGIN_MARKER } from "#isomorphic/index.ts";

const BLOCK_SEPARATOR = "\n\n";

/** Serializes a complete Tiptap document into the two browser clipboard flavors. */
export const contentToClipboardPayload = (
  content: JSONContent,
  type: TiptapContentType,
): ClipboardPayload => {
  const extensions = getBaseExtensions({ type });

  return {
    html: `<div ${REI_CLIPBOARD_ORIGIN_MARKER}>${generateHTML(content, extensions)}</div>`,
    text: generateText(content, extensions, { blockSeparator: BLOCK_SEPARATOR }),
  };
};
