import type { ReviewAnnotation, ReviewDraft } from "@/lib/agents/review/types";
import { m } from "@reintersect/copy/messages";
import { lineLabel } from "@/lib/agents/review/reviewPrompt";
import { ReviewCommentCard } from "./ReviewCommentCard";
import { ReviewCommentForm } from "./ReviewCommentForm";
import { useReviewComments } from "./reviewComments";

interface ReviewAnnotationViewProps {
  readonly annotation: ReviewAnnotation;
  readonly onSave: (draft: ReviewDraft, body: string) => void;
  readonly onClose: (key: string) => void;
  readonly onFocus: () => void;
}

export const ReviewAnnotationView = ({
  annotation,
  onSave,
  onClose,
  onFocus,
}: ReviewAnnotationViewProps) => {
  const comments = useReviewComments();

  if (annotation.kind === "draft") {
    const { draft } = annotation;

    return (
      <ReviewCommentForm
        location={m.agents_review_comment_location_unsent({ line: lineLabel(draft) })}
        onFocus={onFocus}
        onSubmit={(body) => onSave(draft, body)}
        onCancel={() => onClose(draft.key)}
      />
    );
  }

  const { comment } = annotation;

  return (
    <ReviewCommentCard
      comment={comment}
      onFocus={onFocus}
      onUpdate={(body) => comments?.update(comment.id, body)}
      onRemove={() => comments?.remove(comment.id)}
    />
  );
};
