import { Effect } from "effect";
import {
  documentLines,
  documentSections,
  documentText,
  headingMark,
} from "#assets/documentSections";
import { unreadable } from "#assets/officeError";

const HTML_HEADING_OPEN = /<h([1-6])(?:\s[^>]*)?>/gu;

const HTML_BLOCK_END = /<\/(?:h[1-6]|p|li|tr|table)>|<br\s*\/?>/gu;

const HTML_CELL_END = /<\/t[dh]>/gu;

const docxHtml = Effect.fn("assets.docxHtml")(function* (bytes: Uint8Array) {
  const mammoth = yield* Effect.tryPromise({ try: () => import("mammoth"), catch: unreadable });

  const result = yield* Effect.tryPromise({
    try: () =>
      mammoth.default.convertToHtml(
        { buffer: Buffer.from(bytes) },
        { convertImage: mammoth.default.images.imgElement(() => Promise.resolve({ src: "" })) },
      ),
    catch: unreadable,
  });

  return result.value;
});

export const docxText = Effect.fn("assets.docxText")(function* (bytes: Uint8Array) {
  const html = yield* docxHtml(bytes);

  const lines = documentLines(
    html
      .replace(HTML_HEADING_OPEN, (_, level: string) => headingMark(level))
      .replace(HTML_BLOCK_END, "\n")
      .replace(HTML_CELL_END, "\t"),
  );

  return { text: documentText(lines), parts: documentSections(lines) };
});
