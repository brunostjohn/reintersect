import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import type { EditorState, Transaction } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import { QUOTE_NODE_TYPE, quoteContentBlocks, quoteNode } from "@reintersect/tiptap/isomorphic";
import { Extension } from "@tiptap/core";
import { Slice } from "@tiptap/pm/model";
import { Plugin, TextSelection } from "@tiptap/pm/state";
import { Array, Option } from "effect";

const pastedQuote = (slice: Slice) =>
  Option.fromNullable(slice.content.firstChild).pipe(
    Option.filter(
      (node) =>
        slice.openStart === 0 &&
        slice.openEnd === 0 &&
        slice.content.childCount === 1 &&
        node.type.name === QUOTE_NODE_TYPE,
    ),
  );

const isQuote = (node: ProseMirrorNode | null): node is ProseMirrorNode =>
  node?.type.name === QUOTE_NODE_TYPE;

const unwrapOpenStartQuote = (slice: Slice) => {
  const first = slice.content.firstChild;
  if (!(slice.openStart > 0 && isQuote(first))) return slice;

  const single = slice.content.childCount === 1;
  return new Slice(
    first.content.append(slice.content.cut(first.nodeSize)),
    slice.openStart - 1,
    single ? Math.max(slice.openEnd - 1, 0) : slice.openEnd,
  );
};

const unwrapOpenEndQuote = (slice: Slice) => {
  const last = slice.content.lastChild;
  if (!(slice.openEnd > 0 && isQuote(last))) return slice;

  const single = slice.content.childCount === 1;
  return new Slice(
    slice.content.cut(0, slice.content.size - last.nodeSize).append(last.content),
    single ? Math.max(slice.openStart - 1, 0) : slice.openStart,
    slice.openEnd - 1,
  );
};

const quoteBlocks = (quote: ProseMirrorNode) => quoteContentBlocks(quote.toJSON().content ?? []);

const insertsAsBlock = ({ selection }: EditorState) =>
  selection.empty &&
  selection.$from.depth === 1 &&
  selection.$from.parent.isTextblock &&
  selection.$from.parent.content.size === 0;

const dispatchPaste = (view: EditorView, tr: Transaction) => {
  view.dispatch(tr.scrollIntoView().setMeta("paste", true).setMeta("uiEvent", "paste"));
  return true;
};

const insertQuote = (view: EditorView, quote: ProseMirrorNode) => {
  const { schema, selection, tr } = view.state;
  const from = selection.$from.before(1);
  const node = schema.nodeFromJSON(
    quoteNode({
      source: quote.attrs.source,
      anchor: quote.attrs.anchor,
      content: quoteBlocks(quote),
    }),
  );
  const after = from + node.nodeSize;

  tr.replaceWith(from, selection.$from.after(1), node);
  if (!tr.doc.nodeAt(after)?.isTextblock) {
    tr.insert(after, schema.nodes.paragraph.create());
  }
  tr.setSelection(TextSelection.create(tr.doc, after + 1));
  return dispatchPaste(view, tr);
};

const insertQuoteContent = (view: EditorView, quote: ProseMirrorNode) =>
  dispatchPaste(view, view.state.tr.replaceSelection(Slice.maxOpen(quote.content, false)));

export const QuotePaste = Extension.create({
  name: "quotePaste",

  addProseMirrorPlugins() {
    return [
      new Plugin({
        props: {
          transformPasted: (slice) => unwrapOpenEndQuote(unwrapOpenStartQuote(slice)),

          handlePaste: (view, _event, slice) =>
            Option.match(pastedQuote(slice), {
              onNone: () => false,
              onSome: (quote) =>
                Array.isNonEmptyArray(quoteBlocks(quote)) && insertsAsBlock(view.state)
                  ? insertQuote(view, quote)
                  : insertQuoteContent(view, quote),
            }),
        },
      }),
    ];
  },
});
