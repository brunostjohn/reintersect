import type { EditorDraftScope } from "@reintersect/zero/helpers";
import { JsonContentSchema } from "@reintersect/tiptap/isomorphic/validators";
import { captureException } from "@sentry/react-native";
import { Option, pipe, Schema } from "effect";
import Storage from "expo-sqlite/kv-store";
import { isStaleDraft } from "./draftReconcile";

const PersistedEditorDraftSchema = Schema.Struct({
  content: JsonContentSchema,
  updatedAt: Schema.Number,
  targetReplyId: Schema.optional(Schema.NullOr(Schema.String)),
  internal: Schema.optional(Schema.Boolean),
  syncedAt: Schema.optional(Schema.Number),
});

export type PersistedEditorDraft = typeof PersistedEditorDraftSchema.Type;

const decodePersisted = Schema.decodeUnknownOption(Schema.parseJson(PersistedEditorDraftSchema));

export interface LocalDraftKeyParts {
  readonly orgId: string;
  readonly memberId: string;
  readonly scope: EditorDraftScope;
  readonly targetId: string;
}

export const localDraftKey = ({ orgId, memberId, scope, targetId }: LocalDraftKeyParts) =>
  `drafts::${orgId}::${memberId}::${scope}::${targetId}`;

const removeLocalDraft = (key: string) => {
  try {
    Storage.removeItemSync(key);
  } catch (error) {
    captureException(error);
  }
};

export const readLocalDraft = (key: string, now: number) => {
  try {
    const draft = pipe(
      Option.fromNullable(Storage.getItemSync(key)),
      Option.flatMap(decodePersisted),
    );
    const fresh = Option.filter(draft, ({ updatedAt }) => !isStaleDraft(updatedAt, now));
    if (Option.isSome(draft) && Option.isNone(fresh)) removeLocalDraft(key);

    return Option.getOrNull(fresh);
  } catch (error) {
    captureException(error);
    return null;
  }
};

export const writeLocalDraft = (key: string, draft: PersistedEditorDraft) => {
  try {
    Storage.setItemSync(key, JSON.stringify(draft));
  } catch (error) {
    captureException(error);
  }
};
