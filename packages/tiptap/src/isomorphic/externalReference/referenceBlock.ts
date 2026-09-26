import type { JSONContent } from "@tiptap/core";
import type {
  LinkRangeToReferenceOptions,
  ReferenceBlockOptions,
  RemoveReferenceOptions,
  SetReferenceDisplayOptions,
} from "./types.ts";
import { closeHistory } from "@tiptap/pm/history";
import { NodeSelection, TextSelection } from "@tiptap/pm/state";
import { Option, Schema } from "effect";
import { createNodeBase } from "#lib/node.ts";
import {
  type ExternalReferenceAttrs,
  ExternalReferenceAttrsSchema,
  externalReferenceLabel,
  externalReferenceText,
} from "./attrs.ts";
import {
  linkRangeToReference,
  referenceDisplayOf,
  removeReference,
  setReferenceDisplay,
} from "./display.ts";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    referenceBlock: {
      setReferenceDisplay: (options: SetReferenceDisplayOptions) => ReturnType;
      removeReference: (options: RemoveReferenceOptions) => ReturnType;
      linkToReference: (options: LinkRangeToReferenceOptions) => ReturnType;
    };
  }
}

const REFERENCE_BLOCK = "referenceBlock";

const decodeAttrs = Schema.decodeUnknownOption(ExternalReferenceAttrsSchema);

export const makeReferenceBlockNode = (attrs: ExternalReferenceAttrs): JSONContent => ({
  type: REFERENCE_BLOCK,
  attrs: Schema.decodeUnknownSync(ExternalReferenceAttrsSchema)(attrs),
});

export const ReferenceBlock = createNodeBase<ReferenceBlockOptions>({
  name: REFERENCE_BLOCK,
  group: "block",
  atom: true,
  draggable: true,
  selectable: true,

  addOptions: () => ({}),

  addAttributes: () => ({
    provider: { default: null },
    identifier: { default: null },
    url: { default: null },
    title: { default: null },
  }),

  parseHTML: () => [
    {
      tag: `div[data-type="${REFERENCE_BLOCK}"]`,
      priority: 1001,
      getAttrs: (element) =>
        Option.getOrElse(
          decodeAttrs({
            provider: element.getAttribute("data-provider"),
            identifier: element.getAttribute("data-identifier"),
            url: element.getAttribute("data-url"),
            title: element.getAttribute("data-title"),
          }),
          () => false as const,
        ),
    },
  ],

  renderHTML: ({ node }) => [
    "div",
    {
      "data-type": REFERENCE_BLOCK,
      "data-provider": node.attrs.provider,
      "data-identifier": node.attrs.identifier,
      "data-url": node.attrs.url,
      "data-title": node.attrs.title,
    },
    [
      "a",
      { href: node.attrs.url, rel: "noopener noreferrer", target: "_blank" },
      Option.match(decodeAttrs(node.attrs), {
        onNone: () => "",
        onSome: externalReferenceLabel,
      }),
    ],
  ],

  renderText: ({ node }) => externalReferenceText(node.attrs),
  renderMarkdown: (node) => externalReferenceText(node.attrs),

  addCommands: () => ({
    setReferenceDisplay:
      (options) =>
      ({ tr, dispatch }) => {
        const node = tr.doc.nodeAt(options.pos);
        const current = node ? referenceDisplayOf(node) : undefined;

        if (current === undefined || current === "link") return false;
        if (dispatch) setReferenceDisplay(closeHistory(tr), options);
        return true;
      },
    removeReference:
      (options) =>
      ({ tr, dispatch }) => {
        const node = tr.doc.nodeAt(options.pos);
        const current = node ? referenceDisplayOf(node) : undefined;

        if (current === undefined || current === "link") return false;
        if (dispatch) removeReference(closeHistory(tr), options);
        return true;
      },
    linkToReference:
      (options) =>
      ({ tr, dispatch }) => {
        if (options.display === "link") return false;
        if (dispatch) linkRangeToReference(closeHistory(tr), options);
        return true;
      },
  }),

  addKeyboardShortcuts() {
    const selectedBlock = () => {
      const { selection } = this.editor.state;

      return selection instanceof NodeSelection && selection.node.type.name === this.name
        ? selection
        : undefined;
    };

    const selectAdjacentBlock = (direction: -1 | 1) =>
      this.editor.commands.command(({ tr, state }) => {
        const { selection } = state;
        const { $from } = selection;
        const edge = direction < 0 ? 0 : $from.parent.content.size;

        if (!(selection.empty && $from.parent.isTextblock && $from.parentOffset === edge)) {
          return false;
        }

        const container = $from.node($from.depth - 1);
        const siblingIndex = $from.index($from.depth - 1) + direction;
        const sibling = container.maybeChild(siblingIndex);
        if (sibling?.type.name !== this.name) return false;

        const siblingPos = direction < 0 ? $from.before() - sibling.nodeSize : $from.after();

        tr.setSelection(NodeSelection.create(state.doc, siblingPos));
        return true;
      });

    const removeSelectedBlock = () => {
      const selected = selectedBlock();

      return selected !== undefined && this.editor.commands.removeReference({ pos: selected.from });
    };

    return {
      Backspace: () => removeSelectedBlock() || selectAdjacentBlock(-1),
      Delete: () => removeSelectedBlock() || selectAdjacentBlock(1),
      Enter: () => {
        const selected = selectedBlock();
        if (!selected) return false;

        return this.editor.commands.command(({ tr, state }) => {
          const $end = state.doc.resolve(selected.to);
          const { paragraph } = state.schema.nodes;

          if (!$end.parent.canReplaceWith($end.index(), $end.index(), paragraph)) return false;

          tr.insert(selected.to, paragraph.create());
          tr.setSelection(TextSelection.create(tr.doc, selected.to + 1));
          return true;
        });
      },
    };
  },
});
