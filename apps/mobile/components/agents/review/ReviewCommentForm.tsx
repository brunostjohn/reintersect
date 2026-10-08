import { m } from "@reintersect/copy/messages";
import { Button, Text } from "@reintersect/ui-react-native";
import { REVIEW_COMMENT_BODY_MAX_LENGTH } from "@reintersect/zero/mutations";
import { useState } from "react";
import { TextInput, View } from "react-native";
import { useTheme } from "@/hooks/useTheme";
import { ReviewAuthor } from "./ReviewAuthor";

const COMMENT_MIN_HEIGHT = 64;

interface ReviewCommentFormProps {
  readonly location: string;
  readonly initialBody?: string;
  readonly submitLabel?: string;
  readonly onSubmit: (body: string) => void;
  readonly onCancel: () => void;
  readonly onFocus?: () => void;
}

export const ReviewCommentForm = ({
  location,
  initialBody = "",
  submitLabel = m.agents_review_comment_submit(),
  onSubmit,
  onCancel,
  onFocus,
}: ReviewCommentFormProps) => {
  const theme = useTheme();
  const [body, setBody] = useState(initialBody);
  const blank = body.trim().length === 0;

  return (
    <View testID="reviewCommentForm" className="gap-2 rounded-2xl border border-border p-3">
      <ReviewAuthor location={location} />
      <TextInput
        autoFocus
        multiline
        value={body}
        onChangeText={setBody}
        onFocus={onFocus}
        maxLength={REVIEW_COMMENT_BODY_MAX_LENGTH}
        accessibilityLabel={m.agents_review_comment_label()}
        placeholder={m.agents_review_comment_placeholder()}
        placeholderTextColor={theme.mutedForeground}
        selectionColor={theme.foreground}
        scrollEnabled={false}
        textAlignVertical="top"
        style={{ minHeight: COMMENT_MIN_HEIGHT }}
        className="py-1 font-sans text-[16px] text-foreground"
      />
      <View className="flex-row items-center justify-end gap-1.5">
        <Button variant="ghost" size="sm" onPress={onCancel}>
          <Text>{m.common_actions_cancel()}</Text>
        </Button>
        <Button
          size="sm"
          disabled={blank}
          accessibilityState={{ disabled: blank }}
          className={blank ? "opacity-50" : undefined}
          onPress={() => onSubmit(body.trim())}
        >
          <Text>{submitLabel}</Text>
        </Button>
      </View>
    </View>
  );
};
