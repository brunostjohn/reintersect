import type { JSONContent } from "@tiptap/core";

export type GranolaExcerptKind = "heading" | "text" | "quote" | "code" | "item";

export interface GranolaExcerptSpan {
  readonly text: string;
  readonly bold: boolean;
  readonly code: boolean;
  readonly italic: boolean;
  readonly strike: boolean;
}

export interface GranolaExcerptLine {
  readonly kind: GranolaExcerptKind;
  readonly depth: number;
  readonly marker: string | undefined;
  readonly spans: readonly GranolaExcerptSpan[];
}

export const GRANOLA_EXCERPT_LINE_LIMIT = 24;

const hasMark = (node: JSONContent, name: string) =>
  (node.marks ?? []).some((mark) => mark.type === name);

const spanOf = (node: JSONContent): GranolaExcerptSpan => ({
  text: node.text ?? "",
  bold: hasMark(node, "bold"),
  code: hasMark(node, "code"),
  italic: hasMark(node, "italic"),
  strike: hasMark(node, "strike"),
});

const inlineRows = (content: readonly JSONContent[] | undefined) => {
  const rows: GranolaExcerptSpan[][] = [[]];

  for (const node of content ?? []) {
    if (node.type === "hardBreak") {
      rows.push([]);
      continue;
    }

    if (node.type === "text") {
      const span = spanOf(node);
      if (span.text !== "") rows.at(-1)?.push(span);
      continue;
    }

    for (const [index, nested] of inlineRows(node.content).entries()) {
      if (index > 0) rows.push([]);
      rows.at(-1)?.push(...nested);
    }
  }

  return rows;
};

const textLines = (
  node: JSONContent,
  kind: GranolaExcerptKind,
  depth: number,
  marker: string | undefined,
): GranolaExcerptLine[] =>
  inlineRows(node.content)
    .map((spans, index) => ({ kind, depth, marker: index === 0 ? marker : undefined, spans }))
    .filter(({ spans }) => spans.some(({ text }) => text.trim() !== ""));

const codeLines = (node: JSONContent, depth: number): GranolaExcerptLine[] =>
  (node.content ?? [])
    .flatMap(({ text }) => (text ?? "").split("\n"))
    .filter((text) => text.trim() !== "")
    .map((text) => ({
      kind: "code" as const,
      depth,
      marker: undefined,
      spans: [{ text, bold: false, code: true, italic: false, strike: false }],
    }));

const isInline = (node: JSONContent) => node.type === "text" || node.type === "hardBreak";

const leadLines = (
  inline: readonly JSONContent[],
  head: JSONContent | undefined,
  depth: number,
  marker: string,
): GranolaExcerptLine[] => {
  if (inline.length > 0) return textLines({ content: [...inline] }, "item", depth, marker);

  return head === undefined ? [] : blockLines(head, depth, marker);
};

const itemLines = (item: JSONContent, depth: number, marker: string): GranolaExcerptLine[] => {
  const blocks = item.content ?? [];
  const split = blocks.findIndex((node) => !isInline(node));
  const inline = split === -1 ? blocks : blocks.slice(0, split);
  const rest = split === -1 ? [] : blocks.slice(split);
  const lead = leadLines(inline, rest[0], depth, marker);
  const tail = inline.length > 0 ? rest : rest.slice(1);

  return [
    ...lead.map((line) => ({ ...line, kind: "item" as const })),
    ...tail.flatMap((block) => blockLines(block, depth + 1, undefined)),
  ];
};

const listLines = (node: JSONContent, depth: number): GranolaExcerptLine[] =>
  (node.content ?? []).flatMap((item, index) =>
    itemLines(item, depth, node.type === "orderedList" ? `${index + 1}.` : "•"),
  );

function blockLines(
  node: JSONContent,
  depth: number,
  marker: string | undefined,
): GranolaExcerptLine[] {
  switch (node.type) {
    case "heading":
      return textLines(node, "heading", depth, marker);
    case "blockquote":
      return (node.content ?? []).flatMap((child) => textLines(child, "quote", depth, undefined));
    case "bulletList":
    case "orderedList":
      return listLines(node, depth);
    case "codeBlock":
      return codeLines(node, depth);
    default:
      return textLines(node, "text", depth, marker);
  }
}

export const granolaExcerptLines = (
  document: JSONContent,
  limit = GRANOLA_EXCERPT_LINE_LIMIT,
): readonly GranolaExcerptLine[] =>
  (document.content ?? []).flatMap((node) => blockLines(node, 0, undefined)).slice(0, limit);
