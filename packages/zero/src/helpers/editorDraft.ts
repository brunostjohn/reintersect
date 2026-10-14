import { Duration, Schema } from "effect";

const EDITOR_DRAFT_TARGET_ID_MAX_LENGTH = 128;
const EDITOR_DRAFT_CONTENT_MAX_LENGTH = 256_000;
export const EDITOR_DRAFT_TTL = Duration.weeks(2);

export const EditorDraftScopeSchema = Schema.Literal(
  "reply",
  "message",
  "agentPrompt",
  "circleChat",
  "circleChatPane",
);

export type EditorDraftScope = typeof EditorDraftScopeSchema.Type;

export const EditorDraftTargetSchema = Schema.Struct({
  scope: EditorDraftScopeSchema,
  targetId: Schema.String.pipe(
    Schema.minLength(1),
    Schema.maxLength(EDITOR_DRAFT_TARGET_ID_MAX_LENGTH),
  ),
});

export type EditorDraftTarget = typeof EditorDraftTargetSchema.Type;

interface EditorDraftIdOptions extends EditorDraftTarget {
  readonly memberId: string;
}

export const editorDraftId = ({ memberId, scope, targetId }: EditorDraftIdOptions) =>
  `${memberId}:${scope}:${targetId}`;

export const fitsEditorDraftLimit = (content: unknown) =>
  (JSON.stringify(content) ?? "").length <= EDITOR_DRAFT_CONTENT_MAX_LENGTH;
