import type { JSONContent } from "@tiptap/core";
import type { EditorDraftSnapshot, RemoteEditorDraft } from "./draftReconcile";
import type { PersistedEditorDraft } from "./localDraftStore";
import { isEmptyContent } from "@reintersect/tiptap/isomorphic";
import { fitsEditorDraftLimit } from "@reintersect/zero/helpers";
import { Match } from "effect";
import { EMPTY_DRAFT_CONTENT, sameDraftContent } from "./draftContent";
import { DraftDebouncer, REMOTE_DRAFT_WINDOW } from "./draftDebounce";
import { editorDraftSignature, reconcileEditorDraft } from "./draftReconcile";

export type DraftChoices = Pick<EditorDraftSnapshot, "targetReplyId" | "internal">;

export interface SyncedDraftRemoteState {
  readonly row: RemoteEditorDraft | undefined;
  readonly settled: boolean;
  readonly confirmed: boolean;
}

export interface SyncedDraftPorts {
  readonly syncs: () => boolean;
  readonly choices: () => DraftChoices;
  readonly writeLocal: (draft: PersistedEditorDraft) => void;
  readonly saveRemote: (snapshot: EditorDraftSnapshot, onRejected: () => void) => void;
  readonly clearRemote: () => void;
  readonly restoreEditor: (content: JSONContent | null) => boolean;
  readonly restoreChoices?: (choices: DraftChoices) => void;
}

const startsClean = (draft: PersistedEditorDraft | null) =>
  draft === null || isEmptyContent(draft.content) || draft.syncedAt !== undefined;

export class SyncedDraftSession {
  readonly #ports: SyncedDraftPorts;
  #persisted: PersistedEditorDraft | null;
  #editor: JSONContent;
  #echo: JSONContent | null;
  #pending: EditorDraftSnapshot | null = null;
  #revision = 0;
  #syncedRevision: number | null;
  #seenAt: number | null;
  #rejectedSignature: string | null = null;
  #opening = true;
  #remote: SyncedDraftRemoteState = { row: undefined, settled: false, confirmed: true };
  readonly #localDebouncer = new DraftDebouncer(() => this.#writeLocal());
  readonly #remoteDebouncer = new DraftDebouncer(() => this.#saveRemote(), REMOTE_DRAFT_WINDOW);

  constructor(persisted: PersistedEditorDraft | null, ports: SyncedDraftPorts) {
    this.#ports = ports;
    this.#persisted = persisted;
    this.#editor = persisted?.content ?? EMPTY_DRAFT_CONTENT;
    this.#echo = this.#editor;
    this.#syncedRevision = startsClean(persisted) ? 0 : null;
    this.#seenAt = persisted?.syncedAt ?? null;
  }

  capture(content: JSONContent) {
    const echo = this.#echo;
    this.#echo = null;
    if (echo !== null && sameDraftContent(echo, content)) return;

    this.#record(content);
  }

  choicesChanged() {
    this.#record(this.#editor);
  }

  sent() {
    this.#echo = EMPTY_DRAFT_CONTENT;
    this.#record(EMPTY_DRAFT_CONTENT);
  }

  observe(remote: SyncedDraftRemoteState) {
    this.#remote = remote;
    if (remote.settled) this.#reconcile(remote);
  }

  flush() {
    this.#localDebouncer.flushNow();
    this.#remoteDebouncer.flushNow();
  }

  #record(content: JSONContent) {
    this.#editor = content;
    this.#pending = this.#snapshot();
    this.#revision += 1;
    this.#localDebouncer.markChanged();
    if (!isEmptyContent(content)) {
      this.#remoteDebouncer.markChanged();
      return;
    }

    this.#remoteDebouncer.discard();
    this.#clearRemote();
  }

  #snapshot() {
    return { content: this.#editor, ...this.#ports.choices() };
  }

  #persist(draft: PersistedEditorDraft) {
    this.#persisted = draft;
    this.#ports.writeLocal(draft);
  }

  #writeLocal() {
    if (this.#pending === null) return;

    const { content, targetReplyId, internal } = this.#pending;
    const empty = isEmptyContent(content);
    this.#persist({
      content,
      updatedAt: Date.now(),
      targetReplyId: empty ? null : targetReplyId,
      internal: empty ? undefined : internal,
    });
  }

  #saveRemote() {
    if (!this.#ports.syncs()) return;

    const snapshot = this.#pending ?? this.#snapshot();
    if (isEmptyContent(snapshot.content)) {
      this.#clearRemote();
      return;
    }
    if (!fitsEditorDraftLimit(snapshot.content)) return;

    const signature = editorDraftSignature(snapshot);

    this.#rejectedSignature = null;
    this.#ports.saveRemote(snapshot, () => {
      this.#syncedRevision = null;
      this.#rejectedSignature = signature;
    });
  }

  #clearRemote() {
    this.#syncedRevision = this.#revision;
    this.#seenAt = null;
    if (!this.#ports.syncs()) return;
    if (this.#remote.row === undefined && this.#remote.confirmed) return;

    this.#ports.clearRemote();
  }

  #reconcile({ row, confirmed }: SyncedDraftRemoteState) {
    const action = reconcileEditorDraft({
      remote: row,
      editor: this.#snapshot(),
      clean: this.#syncedRevision === this.#revision,
      opening: this.#opening && this.#revision === 0,
      confirmed,
      localUpdatedAt: this.#persisted?.updatedAt ?? null,
      seenAt: this.#seenAt,
      rejectedSignature: this.#rejectedSignature,
      now: Date.now(),
    });
    this.#opening = false;
    if (row !== undefined && action.kind !== "expire") {
      this.#seenAt = Math.max(this.#seenAt ?? row.updatedAt, row.updatedAt);
    }

    Match.value(action).pipe(
      Match.discriminatorsExhaustive("kind")({
        adopt: ({ draft }) => this.#adopt(draft),
        settle: ({ updatedAt }) => this.#settle(updatedAt),
        push: () => this.#saveRemote(),
        discard: () => this.#discard(),
        expire: () => this.#ports.clearRemote(),
        keep: () => undefined,
      }),
    );
  }

  #replaceEditor(content: JSONContent | null, choices: DraftChoices) {
    if (!this.#ports.restoreEditor(content)) return false;

    this.#editor = content ?? EMPTY_DRAFT_CONTENT;
    this.#echo = this.#editor;
    this.#ports.restoreChoices?.(choices);
    this.#pending = null;
    this.#localDebouncer.discard();
    this.#remoteDebouncer.discard();
    this.#syncedRevision = this.#revision;

    return true;
  }

  #adopt(draft: RemoteEditorDraft) {
    if (!this.#replaceEditor(draft.content, draft)) return;

    this.#persist({
      content: draft.content,
      updatedAt: draft.updatedAt,
      targetReplyId: draft.targetReplyId,
      internal: draft.internal,
      syncedAt: draft.updatedAt,
    });
  }

  #settle(updatedAt: number) {
    this.#syncedRevision = this.#revision;
    this.#remoteDebouncer.discard();
    if (!this.#remote.confirmed || this.#persisted?.syncedAt === updatedAt) return;

    this.#localDebouncer.discard();
    this.#persist({
      ...this.#snapshot(),
      updatedAt: this.#persisted?.updatedAt ?? updatedAt,
      syncedAt: updatedAt,
    });
  }

  #discard() {
    if (!this.#replaceEditor(null, { targetReplyId: null, internal: undefined })) return;

    this.#seenAt = null;
    this.#persist({ content: EMPTY_DRAFT_CONTENT, updatedAt: Date.now() });
  }
}
