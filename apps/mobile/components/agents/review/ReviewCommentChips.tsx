import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { MessageSquareText, X } from "lucide-react-native";
import { Pressable, ScrollView, View } from "react-native";
import { Icon } from "@/components/native/Icon";
import { Presence } from "@/components/native/Presence";
import { commentFileLabel, lineLabel } from "@/lib/agents/review/reviewPrompt";
import { useReviewComments } from "./reviewComments";

export const ReviewCommentChips = ({ disabled }: { readonly disabled: boolean }) => {
  const review = useReviewComments();

  if (review === undefined) return null;

  const { reveal: onOpen, remove: onRemove } = review;

  return (
    <Presence value={review.items.length > 0 ? review.items : null}>
      {(comments) => (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerClassName="gap-1.5 px-1 pt-1"
          testID="reviewCommentChips"
        >
          {comments.map((comment) => (
            <View
              key={comment.id}
              className="min-h-12 max-w-64 flex-row items-center gap-2 rounded-2xl bg-muted py-1.5 pr-1 pl-1.5"
            >
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={m.agents_attachment_rail_review_comment({
                  path: comment.path,
                  line: lineLabel(comment),
                  body: comment.body,
                })}
                onPress={() => onOpen(comment.id)}
                className="min-w-0 shrink flex-row items-center gap-2 active:opacity-60"
              >
                <View className="size-9 items-center justify-center rounded-xl bg-background/70">
                  <Icon icon={MessageSquareText} size={15} tone="secondary" />
                </View>
                <View className="min-w-0 shrink">
                  <Text numberOfLines={1} className="font-medium font-[Menlo] text-caption1">
                    {commentFileLabel(comment)}
                  </Text>
                  <Text numberOfLines={2} className="text-caption2 text-muted-foreground">
                    {comment.body}
                  </Text>
                </View>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={m.agents_attachment_rail_remove_review_comment({
                  line: commentFileLabel(comment),
                })}
                accessibilityState={{ disabled }}
                disabled={disabled}
                hitSlop={8}
                onPress={() => onRemove(comment.id)}
                className="size-7 items-center justify-center rounded-full active:opacity-50"
              >
                <Icon icon={X} size={12} tone="secondary" strokeWidth={2.5} />
              </Pressable>
            </View>
          ))}
        </ScrollView>
      )}
    </Presence>
  );
};
