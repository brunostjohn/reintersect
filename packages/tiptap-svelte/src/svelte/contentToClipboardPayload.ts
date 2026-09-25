import type { TiptapContentType } from "@reintersect/tiptap/isomorphic";
import type { JSONContent } from "@tiptap/core";
import type { ClipboardPayload } from "./clipboard";
import { getBaseExtensions, REI_CLIPBOARD_ORIGIN_MARKER } from "@reintersect/tiptap/isomorphic";
import { generateHTML, generateText } from "@tiptap/core";

const BLOCK_SEPARATOR = "\n\n";

/** Serializes a complete Tiptap document into the two browser clipboard flavors. */
export const contentToClipboardPayload = (
  content: JSONContent,
  type: TiptapContentType,
): ClipboardPayload => {
  const extensions = getBaseExtensions({ type });

  return {
    // i18n-ignore: clipboard HTML payload
    html: `<div ${REI_CLIPBOARD_ORIGIN_MARKER}>${generateHTML(content, extensions)}</div>`,
    text: generateText(content, extensions, { blockSeparator: BLOCK_SEPARATOR }),
  };
};
