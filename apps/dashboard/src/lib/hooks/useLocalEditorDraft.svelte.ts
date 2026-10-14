import type { TiptapController } from "@reintersect/tiptap-svelte";
import type { PersistedState } from "runed";
import type { EditorDraftSnapshot, RemoteEditorDraft } from "./editorDraftReconcile";
import type {
  DraftKeyParts,
  LocalEditorDraftScope,
  PersistedEditorDraft,
} from "./localEditorDraftStore";
import { isEmptyContent } from "@reintersect/tiptap/isomorphic";
import { getDocStatus } from "@reintersect/tiptap-svelte";
import { fitsEditorDraftLimit } from "@reintersect/zero/helpers";
import { Duration, Match } from "effect";
import { watch } from "runed";
import { onDestroy } from "svelte";
import { useAuthContext } from "$lib/components/authGuard/context";
import { DraftDebouncer } from "./draftDebounce";
import { editorDraftSignature, reconcileEditorDraft } from "./editorDraftReconcile";
import { EditorDraftRemote } from "./editorDraftRemote.svelte";
import { draftKey, openLocalDraft } from "./localEditorDraftStore";

export type { LocalEditorDraftScope } from "./localEditorDraftStore";
export {
  scheduleStaleLocalEditorDraftSweep,
  stashLocalEditorDraft,
  sweepStaleLocalEditorDrafts,
} from "./localEditorDraftStore";

type EditorDocument = TiptapController["editor"]["state"]["doc"];

interface LocalEditorDraftOptions {
  scope: LocalEditorDraftScope;
  id: () => string;
  controller: TiptapController;
  teamId?: () => string | null;
  sync?: () => boolean;
  targetReplyId?: () => string | null;
  onRestoreTarget?: (targetReplyId: string | null) => void;
  internal?: () => boolean | undefined;
  onRestoreInternal?: (internal: boolean | undefined) => void;
}

interface DraftChoices {
  readonly targetReplyId?: string | null;
  readonly internal?: boolean;
}

const REMOTE_DRAFT_WINDOW = { idle: Duration.millis(1500), maxWait: Duration.seconds(5) };

const startsClean = (draft: PersistedEditorDraft | null) =>
  draft === null || isEmptyContent(draft.content) || draft.syncedAt !== undefined;

class LocalEditorDraft {
  readonly #options: LocalEditorDraftOptions;
  readonly #sync: () => boolean;
  readonly #remote: EditorDraftRemote;
  #persisted: PersistedState<PersistedEditorDraft | null>;
  #key: string;
  #targetId: string;
  #teamId: string | null;
  #pendingDocument: EditorDocument | null = null;
  #pendingTargetReplyId: string | null | undefined;
  #pendingInternal: boolean | undefined;
  #revision = 0;
  #syncedRevision: number | null = 0;
  #seenAt: number | null = null;
  #rejectedSignature: string | null = null;
  #opening = true;
  readonly #localDebouncer = new DraftDebouncer(() => this.#writeLocal());
  readonly #remoteDebouncer = new DraftDebouncer(() => this.#saveRemote(), REMOTE_DRAFT_WINDOW);

  constructor(options: LocalEditorDraftOptions) {
    const { scope, id, controller, targetReplyId, internal } = options;
    const auth = useAuthContext();
    const keyParts = () => ({ orgId: auth.orgId, memberId: auth.memberId, id: id() });
    const sync = options.sync ?? (() => true);

    this.#options = options;
    this.#sync = sync;
    this.#key = draftKey(scope, keyParts());
    this.#targetId = id();
    this.#teamId = options.teamId?.() ?? null;
    this.#persisted = this.#open(keyParts());
    if (this.#persisted.current) controller.restoreContent(this.#persisted.current.content);
    this.#restoreChoices(this.#persisted.current);
    this.#remote = new EditorDraftRemote({ scope, targetId: () => (sync() ? id() : null) });

    const capture = () => {
      const { doc } = controller.editor.state;

      this.#pendingDocument = doc;
      this.#teamId = options.teamId?.() ?? null;
      this.#pendingTargetReplyId = targetReplyId?.();
      this.#pendingInternal = internal?.();
      this.#revision += 1;
      this.#localDebouncer.markChanged();
      if (!getDocStatus(doc).isEmpty) {
        this.#remoteDebouncer.markChanged();
        return;
      }

      this.#remoteDebouncer.discard();
      this.#clearRemote();
    };
    controller.editor.on("update", capture);
    onDestroy(() => {
      controller.editor.off("update", capture);
      this.#localDebouncer.flushNow();
      this.#remoteDebouncer.flushNow();
    });

    watch(
      [() => draftKey(scope, keyParts()), () => targetReplyId?.(), () => internal?.()],
      ([nextKey, nextTarget, nextInternal]) => {
        if (nextKey === this.#key) {
          const moved = nextTarget !== this.#pendingTargetReplyId;
          if (moved || nextInternal !== this.#pendingInternal) capture();
          return;
        }

        this.#localDebouncer.flushNow();
        this.#remoteDebouncer.flushNow();
        this.#key = nextKey;
        this.#targetId = id();
        this.#teamId = options.teamId?.() ?? null;
        this.#persisted = this.#open(keyParts());
        controller.restoreContent(this.#persisted.current?.content ?? null);
        this.#restoreChoices(this.#persisted.current);
      },
      { lazy: true },
    );

    watch([() => this.#remote.row, () => this.#remote.settled, () => this.#remote.confirmed], () =>
      this.#reconcile(),
    );
  }

  #open(parts: DraftKeyParts) {
    const persisted = openLocalDraft(this.#options.scope, parts);

    this.#pendingDocument = null;
    this.#revision = 0;
    this.#syncedRevision = startsClean(persisted.current) ? 0 : null;
    this.#seenAt = persisted.current?.syncedAt ?? null;
    this.#rejectedSignature = null;
    this.#opening = true;

    return persisted;
  }

  #restoreChoices(draft: DraftChoices | null) {
    const { targetReplyId, internal, onRestoreTarget, onRestoreInternal } = this.#options;

    onRestoreTarget?.(draft?.targetReplyId ?? null);
    onRestoreInternal?.(draft?.internal);
    this.#pendingTargetReplyId = targetReplyId?.();
    this.#pendingInternal = internal?.();
  }

  #snapshot(): EditorDraftSnapshot {
    const { controller, targetReplyId, internal } = this.#options;

    return {
      content: controller.editor.state.doc.toJSON(),
      targetReplyId: targetReplyId?.() ?? null,
      internal: internal?.(),
    };
  }

  #writeLocal() {
    if (this.#pendingDocument === null) return;

    const content = this.#pendingDocument.toJSON();
    const empty = isEmptyContent(content);
    this.#persisted.current = {
      content,
      updatedAt: Date.now(),
      targetReplyId: empty ? null : this.#pendingTargetReplyId,
      internal: empty ? undefined : this.#pendingInternal,
    };
  }

  #saveRemote() {
    if (!this.#sync()) return;

    const doc = this.#pendingDocument ?? this.#options.controller.editor.state.doc;
    const status = getDocStatus(doc);
    if (status.isEmpty) {
      this.#clearRemote();
      return;
    }
    const content = doc.toJSON();
    if (status.hasPlaceholder || !fitsEditorDraftLimit(content)) return;

    const key = this.#key;
    const snapshot = {
      content,
      targetReplyId: this.#pendingTargetReplyId ?? null,
      internal: this.#pendingInternal,
    };
    const signature = editorDraftSignature(snapshot);

    this.#rejectedSignature = null;
    this.#remote.save({
      ...snapshot,
      targetId: this.#targetId,
      teamId: this.#teamId,
      onRejected: () => {
        if (this.#key !== key) return;

        this.#syncedRevision = null;
        this.#rejectedSignature = signature;
      },
    });
  }

  #clearRemote() {
    this.#syncedRevision = this.#revision;
    this.#seenAt = null;
    if (!this.#sync()) return;
    if (this.#remote.row === undefined && this.#remote.confirmed) return;

    this.#remote.clear(this.#targetId);
  }

  #reconcile() {
    const remote = this.#remote.row;
    if (!this.#remote.settled) return;
    if (remote !== undefined && remote.targetId !== this.#targetId) return;

    const action = reconcileEditorDraft({
      remote,
      editor: this.#snapshot(),
      clean: this.#syncedRevision === this.#revision,
      opening: this.#opening && this.#revision === 0,
      confirmed: this.#remote.confirmed,
      localUpdatedAt: this.#persisted.current?.updatedAt ?? null,
      seenAt: this.#seenAt,
      rejectedSignature: this.#rejectedSignature,
      now: Date.now(),
    });
    this.#opening = false;
    if (remote !== undefined && action.kind !== "expire") {
      this.#seenAt = Math.max(this.#seenAt ?? remote.updatedAt, remote.updatedAt);
    }

    Match.value(action).pipe(
      Match.discriminatorsExhaustive("kind")({
        adopt: ({ draft }) => this.#adopt(draft),
        settle: ({ updatedAt }) => this.#settle(updatedAt),
        push: () => this.#saveRemote(),
        discard: () => this.#discard(),
        expire: () => this.#remote.clear(this.#targetId),
        keep: () => undefined,
      }),
    );
  }

  #adopt(draft: RemoteEditorDraft) {
    this.#options.controller.restoreContent(draft.content);
    this.#restoreChoices(draft);
    this.#pendingDocument = null;
    this.#localDebouncer.discard();
    this.#remoteDebouncer.discard();
    this.#syncedRevision = this.#revision;
    this.#persisted.current = {
      content: draft.content,
      updatedAt: draft.updatedAt,
      targetReplyId: draft.targetReplyId,
      internal: draft.internal,
      syncedAt: draft.updatedAt,
    };
  }

  #settle(updatedAt: number) {
    this.#syncedRevision = this.#revision;
    this.#remoteDebouncer.discard();
    if (!this.#remote.confirmed || this.#persisted.current?.syncedAt === updatedAt) return;

    this.#localDebouncer.discard();
    this.#persisted.current = {
      ...this.#snapshot(),
      updatedAt: this.#persisted.current?.updatedAt ?? updatedAt,
      syncedAt: updatedAt,
    };
  }

  #discard() {
    this.#options.controller.restoreContent(null);
    this.#restoreChoices(null);
    this.#pendingDocument = null;
    this.#localDebouncer.discard();
    this.#remoteDebouncer.discard();
    this.#syncedRevision = this.#revision;
    this.#seenAt = null;
    this.#persisted.current = {
      content: this.#options.controller.getJSON(),
      updatedAt: Date.now(),
    };
  }
}

export const useLocalEditorDraft = (options: LocalEditorDraftOptions): LocalEditorDraft =>
  new LocalEditorDraft(options);
