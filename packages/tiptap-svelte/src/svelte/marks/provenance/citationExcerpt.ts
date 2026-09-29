import type { JSONContent } from "@tiptap/core";
import { QUOTE_EXCERPT_CONTEXT_LENGTH, quoteRange } from "@reintersect/tiptap/isomorphic";
import { projectPreviewSegments } from "@reintersect/tiptap/isomorphic/projection";
import { Array } from "effect";

const completeCode = (node: JSONContent): JSONContent =>
  node.type === "codeBlock"
    ? {
        type: "paragraph",
        content: node.content?.map((child) => ({
          ...child,
          marks: [...(child.marks ?? []), { type: "code" }],
        })),
      }
    : { ...node, content: node.content?.map(completeCode) };

const previewSegments = (content: JSONContent) =>
  projectPreviewSegments(completeCode(content)).map((segment) =>
    segment.type === "text"
      ? segment
      : {
          type: "text" as const,
          text: `@${segment.attrs.text ?? segment.attrs.id}`,
          marks: { bold: false, italic: false, strike: false, code: false },
        },
  );

export const citationExcerptText = (content: JSONContent) =>
  previewSegments(content)
    .map(({ text }) => text)
    .join("")
    .trim();

const selectedRange = (content: JSONContent, body: string) => {
  const textNodes = (node: JSONContent): readonly JSONContent[] =>
    node.type === "text" ? [node] : (node.content ?? []).flatMap(textNodes);
  const [, ranges] = Array.mapAccum(textNodes(content), 0, (offset, node) => {
    const text = node.text ?? "";
    const from = body.indexOf(text, offset);
    const to = from + text.length;
    return [
      from < 0 ? offset : to,
      {
        from,
        to,
        selected: node.marks?.some((mark) => mark.type === "citationSelection") === true,
      },
    ];
  });
  const selected = ranges.filter((range) => range.selected && range.from >= 0);
  const [first] = selected;
  const last = selected.at(-1);
  return first === undefined || last === undefined ? null : { from: first.from, to: last.to };
};

export const citationExcerpt = (content: JSONContent, quote: string) => {
  const segments = previewSegments(content);
  const body = segments
    .map(({ text }) => text)
    .join("")
    .trimEnd();
  const range = selectedRange(content, body) ?? quoteRange(body, quote);
  const from = range === null ? 0 : Math.max(0, range.from - QUOTE_EXCERPT_CONTEXT_LENGTH);
  const to =
    range === null ? body.length : Math.min(body.length, range.to + QUOTE_EXCERPT_CONTEXT_LENGTH);
  const [, positioned] = Array.mapAccum(segments, 0, (offset, segment) => [
    offset + segment.text.length,
    { ...segment, from: offset, to: offset + segment.text.length },
  ]);

  return {
    leading: from > 0,
    trailing: to < body.length,
    segments: positioned.flatMap((segment) => {
      const start = Math.max(from, segment.from);
      const end = Math.min(to, segment.to);
      if (start >= end) return [];

      const boundaries = [start, range?.from, range?.to, end]
        .filter((value): value is number => value !== undefined && value >= start && value <= end)
        .filter((value, index, values) => values.indexOf(value) === index)
        .sort((left, right) => left - right);

      return boundaries.slice(0, -1).map((offset, index) => ({
        text: segment.text.slice(offset - segment.from, boundaries[index + 1] - segment.from),
        marks: segment.marks,
        highlighted: range !== null && offset >= range.from && offset < range.to,
      }));
    }),
  };
};
