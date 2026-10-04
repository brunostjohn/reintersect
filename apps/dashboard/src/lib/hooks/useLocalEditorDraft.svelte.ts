import type { TiptapController } from "@reintersect/tiptap-svelte";
import type { JSONContent } from "@tiptap/core";
import type { PendingDocument } from "$lib/hooks/draftDebounce";
import { isEmptyContent, JsonContentSchema } from "@reintersect/tiptap/isomorphic";
import { Duration, Option, pipe, Schema } from "effect";
import { PersistedState, watch } from "runed";
import { onDestroy } from "svelte";
import { useAuthContext } from "$lib/components/authGuard/context";
import { DraftDebouncer } from "$lib/hooks/draftDebounce";

export type LocalEditorDraftScope = "reply" | "message" | "agentPrompt";

interface LocalEditorDraftOptions {
  scope: LocalEditorDraftScope;
  id: () => string;
  controller: TiptapController;
  targetReplyId?: () => string | null;
  onRestoreTarget?: (targetReplyId: string | null) => void;
  internal?: () => boolean | undefined;
  onRestoreInternal?: (internal: boolean | undefined) => void;
}

interface DraftKeyParts {
  orgId: string;
  memberId: string;
  id: string;
}

interface StashLocalEditorDraftOptions extends DraftKeyParts {
  scope: LocalEditorDraftScope;
  content: JSONContent;
}

const PersistedEditorDraftSchema = Schema.Struct({
  content: JsonContentSchema,
  updatedAt: Schema.Number,
  targetReplyId: Schema.optional(Schema.NullOr(Schema.String)),
  internal: Schema.optional(Schema.Boolean),
});

type PersistedEditorDraft = typeof PersistedEditorDraftSchema.Type;

const LegacyEditorDraftSchema = JsonContentSchema.pipe(
  Schema.filter((content) => content.type === "doc"),
);

const decodeEnvelope = Schema.decodeUnknownOption(Schema.parseJson(PersistedEditorDraftSchema));
const decodeLegacyDocument = Schema.decodeUnknownOption(Schema.parseJson(LegacyEditorDraftSchema));

const LOCAL_EDITOR_DRAFT_TTL = Duration.weeks(2);

const LEGACY_SCOPE_SEGMENTS: Record<LocalEditorDraftScope, readonly string[]> = {
  reply: ["postReply"],
  message: ["dms"],
  agentPrompt: [],
};

const EDITOR_DRAFT_KEY_KINDS: ReadonlySet<string> = new Set([
  "reply",
  "message",
  "agentPrompt",
  "threadReply",
  ...Object.values(LEGACY_SCOPE_SEGMENTS).flat(),
]);

const draftKey = (segment: string, { orgId, memberId, id }: DraftKeyParts) =>
  `drafts::${orgId}::${memberId}::${segment}::${id}`;

const parseDraft = (raw: string): PersistedEditorDraft | null =>
  pipe(
    decodeEnvelope(raw),
    Option.orElse(() =>
      Option.map(decodeLegacyDocument(raw), (content) => ({ content, updatedAt: Date.now() })),
    ),
    Option.getOrNull,
  );

const draftSerializer = {
  serialize: JSON.stringify,
  deserialize: (raw: string) => {
    const draft = parseDraft(raw);
    return draft && isEmptyContent(draft.content)
      ? { ...draft, targetReplyId: null, internal: undefined }
      : draft;
  },
};

const isEditorDraftKey = (key: string): boolean => {
  if (!key.startsWith("drafts::")) return false;

  const [, , , kind] = key.split("::");
  return kind !== undefined && EDITOR_DRAFT_KEY_KINDS.has(kind);
};

export const sweepStaleLocalEditorDrafts = (): void => {
  const staleBefore = Date.now() - Duration.toMillis(LOCAL_EDITOR_DRAFT_TTL);

  for (const key of Object.keys(localStorage)) {
    if (!isEditorDraftKey(key)) continue;
    const raw = localStorage.getItem(key);
    if (raw === null) continue;

    const envelope = decodeEnvelope(raw);
    if (Option.isSome(envelope)) {
      if (envelope.value.updatedAt < staleBefore) localStorage.removeItem(key);
      continue;
    }

    const legacy = decodeLegacyDocument(raw);
    if (Option.isSome(legacy)) {
      const stamped: PersistedEditorDraft = { content: legacy.value, updatedAt: Date.now() };
      localStorage.setItem(key, JSON.stringify(stamped));
      continue;
    }

    localStorage.removeItem(key);
  }
};

export const scheduleStaleLocalEditorDraftSweep = (): (() => void) => {
  if (typeof requestIdleCallback === "function") {
    const handle = requestIdleCallback(() => sweepStaleLocalEditorDrafts(), { timeout: 10_000 });
    return () => cancelIdleCallback(handle);
  }

  const handle = setTimeout(sweepStaleLocalEditorDrafts, 1000);
  return () => clearTimeout(handle);
};

const migrateLegacyDraft = (scope: LocalEditorDraftScope, parts: DraftKeyParts): void => {
  const key = draftKey(scope, parts);
  if (localStorage.getItem(key) !== null) return;

  for (const segment of LEGACY_SCOPE_SEGMENTS[scope]) {
    const legacyKey = draftKey(segment, parts);
    const raw = localStorage.getItem(legacyKey);
    if (raw === null) continue;

    const draft = parseDraft(raw);
    localStorage.removeItem(legacyKey);
    if (draft !== null) {
      localStorage.setItem(key, JSON.stringify(draft));
      return;
    }
  }
};

const openDraft = (
  scope: LocalEditorDraftScope,
  parts: DraftKeyParts,
): PersistedState<PersistedEditorDraft | null> => {
  migrateLegacyDraft(scope, parts);
  return new PersistedState(draftKey(scope, parts), null, { serializer: draftSerializer, window });
};

const documentHasText = (node: JSONContent): boolean =>
  (node.text ?? "").trim() !== "" || (node.content ?? []).some(documentHasText);

export const stashLocalEditorDraft = ({
  scope,
  orgId,
  memberId,
  id,
  content,
}: StashLocalEditorDraftOptions) => {
  const key = draftKey(scope, { orgId, memberId, id });
  const raw = localStorage.getItem(key);
  const existing = raw === null ? null : parseDraft(raw);
  if (existing !== null && documentHasText(existing.content)) return;

  const stashed: PersistedEditorDraft = { content, updatedAt: Date.now() };
  localStorage.setItem(key, JSON.stringify(stashed));
};

class LocalEditorDraft {
  #persisted: PersistedState<PersistedEditorDraft | null>;
  #key: string;
  #pendingDocument: PendingDocument | null = null;
  #pendingTargetReplyId: string | null | undefined;
  #pendingInternal: boolean | undefined;
  #debouncer = new DraftDebouncer(() => {
    if (this.#pendingDocument === null) return;

    const content = this.#pendingDocument.toJSON();
    const empty = isEmptyContent(content);
    this.#persisted.current = {
      content,
      updatedAt: Date.now(),
      targetReplyId: empty ? null : this.#pendingTargetReplyId,
      internal: empty ? undefined : this.#pendingInternal,
    };
  });

  constructor({
    scope,
    id,
    controller,
    targetReplyId,
    onRestoreTarget,
    internal,
    onRestoreInternal,
  }: LocalEditorDraftOptions) {
    const auth = useAuthContext();
    const keyParts = () => ({ orgId: auth.orgId, memberId: auth.memberId, id: id() });
    const restoreChoices = () => {
      const restored = this.#persisted.current;
      onRestoreTarget?.(restored?.targetReplyId ?? null);
      onRestoreInternal?.(restored?.internal);
      this.#pendingTargetReplyId = targetReplyId?.();
      this.#pendingInternal = internal?.();
    };

    this.#key = draftKey(scope, keyParts());
    this.#persisted = openDraft(scope, keyParts());
    if (this.#persisted.current) {
      controller.restoreContent(this.#persisted.current.content);
    }
    restoreChoices();

    const capture = () => {
      this.#pendingDocument = controller.editor.state.doc;
      this.#pendingTargetReplyId = targetReplyId?.();
      this.#pendingInternal = internal?.();
      this.#debouncer.markChanged();
    };
    controller.editor.on("update", capture);
    onDestroy(() => {
      controller.editor.off("update", capture);
      this.#debouncer.flushNow();
    });

    watch(
      [() => draftKey(scope, keyParts()), () => targetReplyId?.(), () => internal?.()],
      ([nextKey, nextTarget, nextInternal]) => {
        if (nextKey === this.#key) {
          const moved = nextTarget !== this.#pendingTargetReplyId;
          if (moved || nextInternal !== this.#pendingInternal) capture();
          return;
        }

        this.#debouncer.flushNow();
        this.#key = nextKey;
        this.#persisted = openDraft(scope, keyParts());
        controller.restoreContent(this.#persisted.current?.content ?? null);
        this.#pendingDocument = null;
        restoreChoices();
      },
      { lazy: true },
    );
  }
}

export const useLocalEditorDraft = (options: LocalEditorDraftOptions): LocalEditorDraft =>
  new LocalEditorDraft(options);
