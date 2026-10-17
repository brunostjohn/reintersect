import type { ReviewComment } from "@/lib/agents/review/types";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { Pencil, Trash2 } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { Icon } from "@/components/native/Icon";
import { lineLabel } from "@/lib/agents/review/reviewPrompt";
import { ReviewAuthor } from "./ReviewAuthor";
import { ReviewCommentForm } from "./ReviewCommentForm";

interface ReviewCommentCardProps {
  readonly comment: ReviewComment;
  readonly editBody: string | undefined;
  readonly autoFocus: boolean;
  readonly onEdit: () => void;
  readonly onEditChange: (body: string) => void;
  readonly onEditDone: () => void;
  readonly onUpdate: (body: string) => void;
  readonly onRemove: () => void;
  readonly onFocus: () => void;
}

interface CardButtonProps {
  readonly label: string;
  readonly icon: typeof Pencil;
  readonly onPress: () => void;
}

const CardButton = ({ label, icon, onPress }: CardButtonProps) => (
  <Pressable
    accessibilityRole="button"
    accessibilityLabel={label}
    hitSlop={6}
    onPress={onPress}
    className="size-8 items-center justify-center rounded-full active:bg-foreground/[0.06]"
  >
    <Icon icon={icon} size={15} tone="secondary" />
  </Pressable>
);

export const ReviewCommentCard = ({
  comment,
  editBody,
  autoFocus,
  onEdit,
  onEditChange,
  onEditDone,
  onUpdate,
  onRemove,
  onFocus,
}: ReviewCommentCardProps) => {
  const location = m.agents_review_comment_location({ line: lineLabel(comment) });

  if (editBody !== undefined) {
    return (
      <ReviewCommentForm
        location={location}
        value={editBody}
        autoFocus={autoFocus}
        submitLabel={m.common_actions_save()}
        onChangeText={onEditChange}
        onFocus={onFocus}
        onSubmit={(body) => {
          onUpdate(body);
          onEditDone();
        }}
        onCancel={onEditDone}
      />
    );
  }

  return (
    <View
      testID={`reviewComment:${comment.id}`}
      className="gap-1.5 rounded-2xl border border-border p-3"
    >
      <View className="flex-row items-center gap-1">
        <View className="min-w-0 flex-1">
          <ReviewAuthor location={location} />
        </View>
        <CardButton label={m.agents_review_comment_edit()} icon={Pencil} onPress={onEdit} />
        <CardButton label={m.agents_review_comment_remove()} icon={Trash2} onPress={onRemove} />
      </View>
      <Text className="text-[15px] text-foreground leading-5">{comment.body}</Text>
      <Text className="text-caption1 text-muted-foreground">
        {m.agents_review_comment_queued()}
      </Text>
    </View>
  );
};
