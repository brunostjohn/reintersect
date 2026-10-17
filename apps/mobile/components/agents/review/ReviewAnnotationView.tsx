import type { ReviewAnnotation, ReviewDraft } from "@/lib/agents/review/types";
import type { ReviewDraftEditor } from "./reviewDraftEditor";
import { m } from "@reintersect/copy/messages";
import { lineLabel } from "@/lib/agents/review/reviewPrompt";
import { ReviewCommentCard } from "./ReviewCommentCard";
import { ReviewCommentForm } from "./ReviewCommentForm";
import { useReviewComments } from "./reviewComments";
import { useReviewDraftBody } from "./reviewDraftEditor";

interface ReviewAnnotationViewProps {
  readonly annotation: ReviewAnnotation;
  readonly editor: ReviewDraftEditor;
  readonly onSave: (draft: ReviewDraft, body: string) => void;
  readonly onClose: (key: string) => void;
  readonly onFocus: () => void;
}

export const ReviewAnnotationView = ({
  annotation,
  editor,
  onSave,
  onClose,
  onFocus,
}: ReviewAnnotationViewProps) => {
  const comments = useReviewComments();
  const { key } = annotation;
  const body = useReviewDraftBody(editor, key);

  const focus = () => {
    editor.focused(key);
    onFocus();
  };

  if (annotation.kind === "draft") {
    const { draft } = annotation;

    return (
      <ReviewCommentForm
        location={m.agents_review_comment_location_unsent({ line: lineLabel(draft) })}
        value={body ?? ""}
        autoFocus={editor.wantsFocus(key)}
        onChangeText={(text) => editor.write(key, text)}
        onFocus={focus}
        onSubmit={(text) => onSave(draft, text)}
        onCancel={() => onClose(draft.key)}
      />
    );
  }

  const { comment } = annotation;

  return (
    <ReviewCommentCard
      comment={comment}
      editBody={body}
      autoFocus={editor.wantsFocus(key)}
      onEdit={() => editor.open(key, comment.body)}
      onEditChange={(text) => editor.write(key, text)}
      onEditDone={() => editor.drop(key)}
      onFocus={focus}
      onUpdate={(text) => comments?.update(comment.id, text)}
      onRemove={() => {
        editor.drop(key);
        comments?.remove(comment.id);
      }}
    />
  );
};
