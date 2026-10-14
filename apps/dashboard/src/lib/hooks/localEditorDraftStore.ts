import type { EditorDraftScope } from "@reintersect/zero/helpers";
import type { JSONContent } from "@tiptap/core";
import { isEmptyContent, JsonContentSchema } from "@reintersect/tiptap/isomorphic";
import { EDITOR_DRAFT_TTL } from "@reintersect/zero/helpers";
import { Duration, Option, pipe, Schema } from "effect";
import { PersistedState } from "runed";

export type LocalEditorDraftScope = EditorDraftScope;

export interface DraftKeyParts {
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
  syncedAt: Schema.optional(Schema.Number),
});

export type PersistedEditorDraft = typeof PersistedEditorDraftSchema.Type;

const LegacyEditorDraftSchema = JsonContentSchema.pipe(
  Schema.filter((content) => content.type === "doc"),
);

const decodeEnvelope = Schema.decodeUnknownOption(Schema.parseJson(PersistedEditorDraftSchema));
const decodeLegacyDocument = Schema.decodeUnknownOption(Schema.parseJson(LegacyEditorDraftSchema));

const LEGACY_SCOPE_SEGMENTS: Record<LocalEditorDraftScope, readonly string[]> = {
  reply: ["postReply"],
  message: ["dms"],
  agentPrompt: [],
  circleChat: [],
  circleChatPane: [],
};

const EDITOR_DRAFT_KEY_KINDS: ReadonlySet<string> = new Set([
  "reply",
  "message",
  "agentPrompt",
  "circleChat",
  "circleChatPane",
  "threadReply",
  ...Object.values(LEGACY_SCOPE_SEGMENTS).flat(),
]);

export const draftKey = (segment: string, { orgId, memberId, id }: DraftKeyParts) =>
  `drafts::${orgId}::${memberId}::${segment}::${id}`;

const isStaleDraft = (updatedAt: number) =>
  updatedAt < Date.now() - Duration.toMillis(EDITOR_DRAFT_TTL);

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
  for (const key of Object.keys(localStorage)) {
    if (!isEditorDraftKey(key)) continue;
    const raw = localStorage.getItem(key);
    if (raw === null) continue;

    const envelope = decodeEnvelope(raw);
    if (Option.isSome(envelope)) {
      if (isStaleDraft(envelope.value.updatedAt)) localStorage.removeItem(key);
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

export const openLocalDraft = (
  scope: LocalEditorDraftScope,
  parts: DraftKeyParts,
): PersistedState<PersistedEditorDraft | null> => {
  const key = draftKey(scope, parts);
  const raw = localStorage.getItem(key);
  const stored = raw === null ? null : parseDraft(raw);

  migrateLegacyDraft(scope, parts);
  if (stored !== null && isStaleDraft(stored.updatedAt)) localStorage.removeItem(key);

  return new PersistedState<PersistedEditorDraft | null>(key, null, {
    serializer: draftSerializer,
    window,
  });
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
