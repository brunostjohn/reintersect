import type { Attachment } from "svelte/attachments";
import type { RecapCopyOptions } from "./types";
import { callClipHtml } from "@reintersect/tiptap/isomorphic";
import { Option } from "effect";
import { on } from "svelte/events";
import { recapClipOfRange } from "./recapClip";
import { isEditableRange } from "./recapClipDom";

const selectedRange = (root: HTMLElement) => {
  const selection = root.ownerDocument.getSelection();

  if (!selection || selection.isCollapsed || selection.rangeCount === 0) return Option.none();

  const range = selection.getRangeAt(0);

  return root.contains(range.commonAncestorContainer) && !isEditableRange(range)
    ? Option.some({ range, text: selection.toString() })
    : Option.none();
};

export const recapCopy =
  (options: () => RecapCopyOptions): Attachment<HTMLElement> =>
  (root) =>
    on(root, "copy", (event) => {
      const clipboard = event.clipboardData;

      if (!clipboard) return;

      Option.match(
        Option.flatMap(selectedRange(root), ({ range, text }) =>
          Option.map(recapClipOfRange({ range, text, options: options() }), (clip) => ({
            clip,
            text,
          })),
        ),
        {
          onNone: () => undefined,
          onSome: ({ clip, text }) => {
            event.preventDefault();
            clipboard.setData("text/html", callClipHtml(clip));
            clipboard.setData("text/plain", text);
          },
        },
      );
    });
