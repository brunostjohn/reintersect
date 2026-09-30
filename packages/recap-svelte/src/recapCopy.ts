import type { CallClip } from "@reintersect/tiptap/isomorphic";
import type { Attachment } from "svelte/attachments";
import type { RecapClipCall, RecapCopyOptions } from "./types";
import { callRecapLocation } from "@reintersect/effect/schema/externalReferences";
import { callClipsHtml } from "@reintersect/tiptap/isomorphic";
import { type Array, Match, Option } from "effect";
import { on } from "svelte/events";
import { recapClipsOfRange } from "./recapClip";
import { isEditableRange } from "./recapClipDom";

export const recapCallIdentity = (call: RecapClipCall) =>
  Match.value(call.source).pipe(
    Match.tag("app", ({ url }) =>
      Option.getOrNull(
        Option.map(Option.fromNullable(callRecapLocation(url)), (location) => ({
          ...location,
          title: call.title.trim(),
          timelineOriginMs: call.timelineOriginMs,
        })),
      ),
    ),
    Match.tag("share", () => null),
    Match.exhaustive,
  );

interface RecapClipboardHtmlOptions {
  readonly clips: Array.NonEmptyReadonlyArray<CallClip>;
  readonly call: RecapClipCall;
}

export const recapClipboardHtml = ({ clips, call }: RecapClipboardHtmlOptions) =>
  callClipsHtml({ clips, identity: recapCallIdentity(call) });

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
        Option.gen(function* () {
          const { range, text } = yield* selectedRange(root);
          const current = options();
          const call = yield* Option.fromNullable(current.call);
          const clips = yield* recapClipsOfRange({ range, text, options: current });

          return { html: recapClipboardHtml({ clips, call }), text };
        }),
        {
          onNone: () => undefined,
          onSome: ({ html, text }) => {
            event.preventDefault();
            clipboard.setData("text/html", html);
            clipboard.setData("text/plain", text);
          },
        },
      );
    });
