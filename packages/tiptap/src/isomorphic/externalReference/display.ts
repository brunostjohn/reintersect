import type {
  Node as ProseMirrorNode,
  Schema as ProseMirrorSchema,
  ResolvedPos,
} from "@tiptap/pm/model";
import type { Transaction } from "@tiptap/pm/state";
import type {
  LinkRangeToReferenceOptions,
  RemoveReferenceOptions,
  ReplaceRangeWithReferenceOptions,
  SetReferenceDisplayOptions,
} from "./types.ts";
import { getMarkRange } from "@tiptap/core";
import { Fragment } from "@tiptap/pm/model";
import { Selection, TextSelection } from "@tiptap/pm/state";
import { Array, Match, Option, Schema } from "effect";
import { type ExternalReferenceAttrs, ExternalReferenceAttrsSchema } from "./attrs.ts";

const hasLinkMark = (node: ProseMirrorNode) =>
  node.isText && node.marks.some((mark) => mark.type.name === "link");

export const referenceDisplayOf = (node: ProseMirrorNode) =>
  Match.value(node.type.name).pipe(
    Match.when("externalReference", () => "chip" as const),
    Match.when("referenceBlock", () => "block" as const),
    Match.orElse(() => (hasLinkMark(node) ? ("link" as const) : undefined)),
  );

const isBlankTextblock = (node: ProseMirrorNode) =>
  node.isTextblock &&
  Array.every(node.content.content, (child) => child.isText && child.textContent.trim() === "");

const linkText = (schema: ProseMirrorSchema, attrs: ExternalReferenceAttrs) =>
  schema.text(attrs.url, schema.marks.link ? [schema.marks.link.create({ href: attrs.url })] : []);

const placeBlock = (tr: Transaction, $pos: ResolvedPos, block: ProseMirrorNode) => {
  const { depth } = $pos;
  const container = $pos.node(depth - 1);
  const index = $pos.index(depth - 1);
  const start = $pos.before(depth);

  if (isBlankTextblock($pos.parent) && container.canReplaceWith(index, index + 1, block.type)) {
    tr.replaceWith(start, start + $pos.parent.nodeSize, block);
    return start;
  }

  const insertAt = container.canReplaceWith(index + 1, index + 1, block.type)
    ? $pos.after(depth)
    : $pos.after(1);

  tr.insert(insertAt, block);
  return insertAt;
};

const PLACED_BLOCK_META = "referenceBlockPlacedAt";

export const placedReferenceBlockPos = (tr: Transaction): number | undefined =>
  tr.getMeta(PLACED_BLOCK_META);

const cursorAfterPlacedBlock = (tr: Transaction, blockPos: number, block: ProseMirrorNode) => {
  const end = blockPos + block.nodeSize;
  const $end = tr.doc.resolve(end);
  const { paragraph } = tr.doc.type.schema.nodes;

  if (!$end.nodeAfter && $end.parent.canReplaceWith($end.index(), $end.index(), paragraph)) {
    tr.insert(end, paragraph.create());
  }

  return tr
    .setMeta(PLACED_BLOCK_META, blockPos)
    .setSelection(Selection.near(tr.doc.resolve(end), 1));
};

const insertBlockAt = (tr: Transaction, pos: number, attrs: ExternalReferenceAttrs) => {
  const blockType = tr.doc.type.schema.nodes.referenceBlock;
  if (!blockType) return tr;

  const block = blockType.create(attrs);
  return cursorAfterPlacedBlock(tr, placeBlock(tr, tr.doc.resolve(pos), block), block);
};

const replaceWithInline = (tr: Transaction, from: number, to: number, content: Fragment) =>
  tr.replaceWith(from, to, content).setSelection(TextSelection.create(tr.doc, from + content.size));

const replaceBlockWithParagraph = (tr: Transaction, pos: number, inline: ProseMirrorNode) => {
  const block = tr.doc.nodeAt(pos);
  const paragraph = tr.doc.type.schema.nodes.paragraph.create(null, inline);

  tr.replaceWith(pos, pos + (block?.nodeSize ?? 0), paragraph);
  return tr.setSelection(TextSelection.create(tr.doc, pos + 1 + inline.nodeSize));
};

export const replaceRangeWithReference = (
  tr: Transaction,
  { from, to, attrs, display }: ReplaceRangeWithReferenceOptions,
) => {
  const { schema } = tr.doc.type;

  if (display === "link") return tr;
  if (display === "block") return insertBlockAt(tr.delete(from, to), from, attrs);

  const chip = schema.nodes.externalReference.create(attrs);
  const $to = tr.doc.resolve(to);
  const atTextblockEnd = $to.parentOffset === $to.parent.content.size;

  return replaceWithInline(
    tr,
    from,
    to,
    Fragment.from(atTextblockEnd ? [chip, schema.text(" ")] : [chip]),
  );
};

export const setReferenceDisplay = (
  tr: Transaction,
  { pos, display }: SetReferenceDisplayOptions,
) => {
  const node = tr.doc.nodeAt(pos);
  const current = node ? referenceDisplayOf(node) : undefined;
  const attrs = Schema.decodeUnknownOption(ExternalReferenceAttrsSchema)(node?.attrs);
  const { schema } = tr.doc.type;

  if (!node || current === undefined || current === "link" || current === display) return tr;
  if (Option.isNone(attrs)) return tr;

  if (display === "block")
    return insertBlockAt(tr.delete(pos, pos + node.nodeSize), pos, attrs.value);

  const inline =
    display === "chip"
      ? schema.nodes.externalReference.create(attrs.value)
      : linkText(schema, attrs.value);

  if (current === "block") return replaceBlockWithParagraph(tr, pos, inline);

  return replaceWithInline(tr, pos, pos + node.nodeSize, Fragment.from(inline));
};

export const removeReference = (tr: Transaction, { pos }: RemoveReferenceOptions) => {
  const node = tr.doc.nodeAt(pos);
  const display = node ? referenceDisplayOf(node) : undefined;

  if (!node || display === undefined || display === "link") return tr;
  if (display === "chip") return tr.delete(pos, pos + node.nodeSize);

  if (tr.doc.resolve(pos).parent.childCount === 1) {
    tr.replaceWith(pos, pos + node.nodeSize, tr.doc.type.schema.nodes.paragraph.create());
  } else {
    tr.delete(pos, pos + node.nodeSize);
  }

  const $next = tr.doc.resolve(Math.min(pos, tr.doc.content.size));

  return tr.setSelection(
    Selection.findFrom($next, 1, true) ??
      Selection.findFrom($next, -1, true) ??
      Selection.atStart(tr.doc),
  );
};

export const linkRangeToReference = (
  tr: Transaction,
  { from, to, attrs, display }: LinkRangeToReferenceOptions,
) => {
  const { link } = tr.doc.type.schema.marks;
  const range = link ? getMarkRange(tr.doc.resolve(from), link) : undefined;

  return replaceRangeWithReference(tr, {
    from: Math.min(range?.from ?? from, from),
    to: Math.max(range?.to ?? to, to),
    attrs,
    display,
  });
};
