import type { ExternalReferenceTarget } from "@reintersect/effect/schema";
import type { ExternalReferenceAttrs, ReferenceDisplay } from "@reintersect/tiptap/isomorphic";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { type EditorState, PluginKey, type StateField } from "@tiptap/pm/state";

export interface OpenReferencePaste {
  readonly from: number;
  readonly to: number;
  readonly href: string;
  readonly attrs: ExternalReferenceAttrs | undefined;
  readonly target: ExternalReferenceTarget | undefined;
  readonly pendingToken: symbol | undefined;
  readonly preferred: ReferenceDisplay;
}

export type ReferencePasteMeta = { action: "open"; open: OpenReferencePaste } | { action: "close" };

export const CLOSE_REFERENCE_PASTE: ReferencePasteMeta = { action: "close" };

export const referencePasteKey = new PluginKey<OpenReferencePaste | null>("referencePaste");

const holdsPastedLink = (doc: ProseMirrorNode, { from, href, to }: OpenReferencePaste) => {
  if (to <= from || to > doc.content.size || doc.resolve(to).textOffset > 0) return false;

  const { content } = doc.slice(from, to);
  const textNode = content.childCount === 1 ? content.firstChild : undefined;
  if (!(textNode?.isText && textNode.text === href)) return false;

  return textNode.marks.some((mark) => mark.type.name === "link" && mark.attrs.href === href);
};

export const referencePasteState: StateField<OpenReferencePaste | null> = {
  init: () => null,
  apply(transaction, open) {
    const meta = transaction.getMeta(referencePasteKey) as ReferencePasteMeta | undefined;
    if (meta) return meta.action === "open" ? meta.open : null;
    if (!open) return null;

    const { mapping } = transaction;
    const mapped = { ...open, from: mapping.map(open.from, -1), to: mapping.map(open.to, -1) };

    return transaction.docChanged && !holdsPastedLink(transaction.doc, mapped) ? null : mapped;
  },
};

export const hasLeftReferencePaste = (
  { from, to }: OpenReferencePaste,
  { selection }: EditorState,
) => selection.from < from || selection.to > to;

export const canOpenReferencePaste = ({ schema, selection, storedMarks }: EditorState) => {
  const { $from, empty } = selection;
  const linkType = schema.marks.link;

  return Boolean(
    empty &&
      linkType &&
      !$from.parent.type.spec.code &&
      !(storedMarks ?? $from.marks()).some((mark) => mark.type.spec.code) &&
      $from.parent.type.allowsMarkType(linkType),
  );
};
