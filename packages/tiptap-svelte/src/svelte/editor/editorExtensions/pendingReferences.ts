import type { ExternalReferenceAttrs } from "@reintersect/tiptap/isomorphic";
import type { Fragment } from "@tiptap/pm/model";
import type { EditorView } from "@tiptap/pm/view";
import { Plugin, PluginKey, type Transaction } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";

interface PendingReferenceRange {
  from: number;
  to: number;
}

interface PendingReferenceSpec {
  token: symbol;
  original: Fragment;
}

type PendingReferenceMeta =
  | { action: "add"; from: number; to: number; token: symbol }
  | { action: "remove"; token: symbol };

export interface PendingReference extends PendingReferenceRange {
  unchanged: boolean;
}

interface FinishPendingReferenceOptions {
  token: symbol;
  apply?: (tr: Transaction, pending: PendingReference) => void;
}

interface SwapReferenceTitleOptions {
  token: symbol;
  attrs: ExternalReferenceAttrs;
}

export const pendingReferenceKey = new PluginKey<DecorationSet>("pendingReferences");

export const addPendingReference = (tr: Transaction, { from, to }: PendingReferenceRange) => {
  const token = Symbol("pendingReference");
  const meta: PendingReferenceMeta = { action: "add", from, to, token };

  tr.setMeta(pendingReferenceKey, meta);
  return token;
};

export const pendingReferencePlugin = () =>
  new Plugin<DecorationSet>({
    key: pendingReferenceKey,
    state: {
      init: () => DecorationSet.empty,
      apply(transaction, decorations) {
        const mapped = decorations.map(transaction.mapping, transaction.doc);
        const meta = transaction.getMeta(pendingReferenceKey) as PendingReferenceMeta | undefined;
        if (!meta) return mapped;

        if (meta.action === "remove") {
          return mapped.remove(
            mapped.find(undefined, undefined, (spec) => spec.token === meta.token),
          );
        }

        const tracked: PendingReferenceSpec = {
          token: meta.token,
          original: transaction.doc.slice(meta.from, meta.to).content,
        };

        return mapped.add(transaction.doc, [Decoration.inline(meta.from, meta.to, {}, tracked)]);
      },
    },
  });

const findPendingReference = (view: EditorView, token: symbol) => {
  const [decoration] =
    pendingReferenceKey
      .getState(view.state)
      ?.find(undefined, undefined, (spec) => spec.token === token) ?? [];
  if (!decoration) return;

  const { original } = decoration.spec as PendingReferenceSpec;
  const { from, to } = decoration;
  const unchanged = view.state.doc.slice(from, to).content.eq(original);

  return { from, to, unchanged } satisfies PendingReference;
};

const removeMeta = (token: symbol): PendingReferenceMeta => ({ action: "remove", token });

export const finishPendingReference = (
  view: EditorView,
  { token, apply }: FinishPendingReferenceOptions,
) => {
  const pending = findPendingReference(view, token);
  if (!pending) return;

  const tr = view.state.tr.setMeta(pendingReferenceKey, removeMeta(token));

  apply?.(tr, pending);
  view.dispatch(tr);
  return tr;
};

export const swapReferenceTitle = (view: EditorView, { token, attrs }: SwapReferenceTitleOptions) =>
  finishPendingReference(view, {
    token,
    apply: (tr, { from, unchanged }) => {
      if (!(unchanged && tr.doc.nodeAt(from))) return;

      tr.setNodeMarkup(from, undefined, attrs).setMeta("addToHistory", false);
    },
  });
