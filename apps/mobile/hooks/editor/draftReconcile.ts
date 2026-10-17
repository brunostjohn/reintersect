import type { JSONContent } from "@tiptap/core";
import { isEmptyContent } from "@reintersect/tiptap/isomorphic";
import { EDITOR_DRAFT_TTL } from "@reintersect/zero/helpers";
import { Array, Duration, Order, Predicate } from "effect";

export interface EditorDraftSnapshot {
  readonly content: JSONContent;
  readonly targetReplyId: string | null;
  readonly internal: boolean | undefined;
}

export interface RemoteEditorDraft extends EditorDraftSnapshot {
  readonly targetId: string;
  readonly updatedAt: number;
}

export interface ReconcileEditorDraftOptions {
  readonly remote: RemoteEditorDraft | undefined;
  readonly editor: EditorDraftSnapshot;
  readonly clean: boolean;
  readonly opening: boolean;
  readonly confirmed: boolean;
  readonly localUpdatedAt: number | null;
  readonly seenAt: number | null;
  readonly rejectedSignature: string | null;
  readonly now: number;
}

export type RemoteDraftAction =
  | { readonly kind: "adopt"; readonly draft: RemoteEditorDraft }
  | { readonly kind: "settle"; readonly updatedAt: number }
  | { readonly kind: "push" }
  | { readonly kind: "discard" }
  | { readonly kind: "expire" }
  | { readonly kind: "keep" };

const byKey = Order.mapInput(Order.string, ([key]: readonly [string, unknown]) => key);

const sortKeys = (_key: string, value: unknown) =>
  Predicate.isRecord(value) ? Object.fromEntries(Array.sort(Object.entries(value), byKey)) : value;

export const editorDraftSignature = ({ content, targetReplyId, internal }: EditorDraftSnapshot) =>
  JSON.stringify([content, targetReplyId, internal ?? null], sortKeys);

export const isStaleDraft = (updatedAt: number, now: number) =>
  updatedAt < now - Duration.toMillis(EDITOR_DRAFT_TTL);

const KEEP: RemoteDraftAction = { kind: "keep" };

const whenAbsent = ({
  editor,
  clean,
  opening,
  confirmed,
  seenAt,
}: ReconcileEditorDraftOptions): RemoteDraftAction => {
  if (isEmptyContent(editor.content)) return KEEP;
  if (clean && seenAt !== null) return confirmed ? { kind: "discard" } : KEEP;

  return opening ? { kind: "push" } : KEEP;
};

const whenPresent = (
  remote: RemoteEditorDraft,
  {
    editor,
    clean,
    opening,
    localUpdatedAt,
    seenAt,
    rejectedSignature,
    now,
  }: ReconcileEditorDraftOptions,
): RemoteDraftAction => {
  const signature = editorDraftSignature(remote);

  if (isStaleDraft(remote.updatedAt, now)) return { kind: "expire" };
  if (signature === rejectedSignature) return KEEP;
  if (signature === editorDraftSignature(editor)) {
    return { kind: "settle", updatedAt: remote.updatedAt };
  }
  if (seenAt !== null && remote.updatedAt <= seenAt) return KEEP;
  if (clean) return { kind: "adopt", draft: remote };
  if (!opening) return KEEP;

  return remote.updatedAt > (localUpdatedAt ?? 0)
    ? { kind: "adopt", draft: remote }
    : { kind: "push" };
};

export const reconcileEditorDraft = (options: ReconcileEditorDraftOptions): RemoteDraftAction =>
  options.remote === undefined ? whenAbsent(options) : whenPresent(options.remote, options);
