import type { IntegrationBlockAttrs } from "@reintersect/tiptap/isomorphic";
import type { Editor, Range } from "@tiptap/core";
import type { Fragment, Node as ProseMirrorNode } from "@tiptap/pm/model";
import type { EditorState, Transaction } from "@tiptap/pm/state";
import type { Contexts } from "#lib/svelte/index.ts";
import { createId } from "@paralleldrive/cuid2";
import { INTEGRATION_BLOCK } from "@reintersect/tiptap/isomorphic";
import { findChildren, Node } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { ReplaceAroundStep, ReplaceStep } from "@tiptap/pm/transform";
import { Array, Option } from "effect";
import { SvelteNodeViewRenderer } from "#lib/svelte/index.ts";
import PlaceholderComponent from "./PlaceholderComponent.svelte";

export const INTEGRATION_BLOCK_PLACEHOLDER = "integrationBlockPlaceholder";

export interface IntegrationBlockPlaceholderAttrs {
  readonly id: string;
  readonly title: string;
  readonly appName: string;
  readonly iconUrl: string | null;
}

export interface IntegrationBlockPlaceholderOptions {
  contexts: Contexts;
}

type SettledBlocks = ReadonlyMap<string, IntegrationBlockAttrs | null>;

interface SettleMeta {
  readonly id: string;
  readonly attrs: IntegrationBlockAttrs | null;
}

interface InsertPendingIntegrationBlockOptions {
  readonly editor: Editor;
  readonly range: Range;
  readonly pending: Omit<IntegrationBlockPlaceholderAttrs, "id">;
  readonly insert: () => Promise<IntegrationBlockAttrs | undefined>;
}

const placeholderKey = new PluginKey<SettledBlocks>(INTEGRATION_BLOCK_PLACEHOLDER);

const isPlaceholder = (node: ProseMirrorNode) => node.type.name === INTEGRATION_BLOCK_PLACEHOLDER;

const holdsPlaceholder = (fragment: Fragment): boolean =>
  Array.some(fragment.content, (node) => isPlaceholder(node) || holdsPlaceholder(node.content));

const mayRevealPlaceholder = (tr: Transaction) =>
  tr.getMeta(placeholderKey) !== undefined ||
  Array.some(
    tr.steps,
    (step) =>
      (step instanceof ReplaceStep || step instanceof ReplaceAroundStep) &&
      holdsPlaceholder(step.slice.content),
  );

const settledNode = (state: EditorState, attrs: IntegrationBlockAttrs | null | undefined) =>
  Option.flatMap(Option.fromNullable(attrs), (settled) =>
    Option.fromNullable(state.schema.nodes[INTEGRATION_BLOCK]?.create(settled)),
  );

const resolveSettled = (state: EditorState) => {
  const settled = placeholderKey.getState(state) ?? new Map();
  const found = findChildren(
    state.doc,
    (node) => isPlaceholder(node) && settled.has(node.attrs.id),
  );

  if (found.length === 0) return null;

  return Array.reduce(found, state.tr.setMeta("addToHistory", false), (tr, { node, pos }) => {
    const from = tr.mapping.map(pos);
    const to = from + node.nodeSize;

    return Option.match(settledNode(state, settled.get(node.attrs.id)), {
      onNone: () => tr.delete(from, to),
      onSome: (block) => tr.replaceWith(from, to, block),
    });
  });
};

const placeholderPlugin = () =>
  new Plugin<SettledBlocks>({
    key: placeholderKey,
    state: {
      init: () => new Map(),
      apply: (tr, settled) =>
        Option.match(Option.fromNullable<SettleMeta>(tr.getMeta(placeholderKey)), {
          onNone: () => settled,
          onSome: ({ id, attrs }) => new Map([...settled, [id, attrs]]),
        }),
    },
    appendTransaction: (transactions, _previous, state) =>
      Array.some(transactions, mayRevealPlaceholder) ? resolveSettled(state) : null,
  });

export const IntegrationBlockPlaceholder = Node.create<IntegrationBlockPlaceholderOptions>({
  name: INTEGRATION_BLOCK_PLACEHOLDER,
  group: "block",
  atom: true,
  draggable: false,
  selectable: false,

  addOptions: () => ({ contexts: new Map() }),

  addAttributes: () => ({
    id: { default: null, rendered: false },
    title: { default: "", rendered: false },
    appName: { default: "", rendered: false },
    iconUrl: { default: null, rendered: false },
  }),

  renderHTML: ({ node }) => [
    "div",
    { "data-type": INTEGRATION_BLOCK_PLACEHOLDER, "data-id": node.attrs.id },
  ],

  addNodeView() {
    return SvelteNodeViewRenderer(PlaceholderComponent, this.options.contexts);
  },

  addProseMirrorPlugins: () => [placeholderPlugin()],
});

export const insertPendingIntegrationBlock = ({
  editor,
  range,
  pending,
  insert,
}: InsertPendingIntegrationBlockOptions) => {
  const id = createId();
  const settle = (attrs: IntegrationBlockAttrs | null) => {
    if (editor.isDestroyed) return;

    const meta: SettleMeta = { id, attrs };

    editor.view.dispatch(editor.state.tr.setMeta(placeholderKey, meta));
  };

  editor
    .chain()
    .focus()
    .deleteRange(range)
    .insertContentAt(range.from, { type: INTEGRATION_BLOCK_PLACEHOLDER, attrs: { ...pending, id } })
    .run();

  return insert().then(
    (attrs) => settle(attrs ?? null),
    () => settle(null),
  );
};
