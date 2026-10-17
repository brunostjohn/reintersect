import { m } from "@reintersect/copy/messages";
import { MEMBER_BIO_MAX, normalizeBio } from "@reintersect/effect/schema";
import { cn, Text } from "@reintersect/ui-react-native";
import { Either } from "effect";
import { View } from "react-native";
import { TextField } from "@/components/native/TextField";
import { useAutosave } from "./useAutosave";

const COUNTER_WARNING = MEMBER_BIO_MAX - 20;

const bioDraft = (value: string | null) => value ?? "";

const counterTone = (length: number) => {
  if (length > MEMBER_BIO_MAX) return "text-destructive";
  if (length >= COUNTER_WARNING) return "text-foreground";

  return "text-muted-foreground";
};

export interface ProfileBioFieldProps {
  value: string | null;
  failure?: string;
  onSave: (bio: string | null) => void;
}

export const ProfileBioField = ({ value, failure, onSave }: ProfileBioFieldProps) => {
  const field = useAutosave({
    value,
    toDraft: bioDraft,
    key: bioDraft,
    onSave,
    parse: (draft) =>
      draft.length > MEMBER_BIO_MAX
        ? Either.left(m.member_profile_bio_too_long({ max: MEMBER_BIO_MAX }))
        : Either.right(normalizeBio(draft)),
  });
  const { length } = field.draft;
  const message =
    length > MEMBER_BIO_MAX ? m.member_profile_bio_too_long({ max: MEMBER_BIO_MAX }) : failure;

  return (
    <View className="min-w-0 px-4 pt-4 pb-2">
      <Text className="font-medium text-sm">{m.member_profile_bio_label()}</Text>
      <TextField
        testID="profileBioField"
        accessibilityLabel={m.member_profile_bio_label()}
        accessibilityHint={message ?? m.member_profile_bio_hint()}
        multiline
        value={field.draft}
        onChangeText={field.onChangeText}
        onFocus={field.onFocus}
        onBlur={field.onBlur}
        placeholder={m.member_profile_bio_placeholder()}
        invalid={message !== undefined}
        autoCapitalize="sentences"
        containerClassName="mt-1.5"
      />
      <View className="min-h-6 flex-row items-start justify-between gap-3 pt-1">
        <Text
          accessibilityLiveRegion={message ? "polite" : undefined}
          className={cn(
            "min-w-0 shrink text-[13px] leading-5",
            message ? "text-destructive" : "text-muted-foreground",
          )}
        >
          {message ?? m.member_profile_bio_hint()}
        </Text>
        <Text
          accessibilityLabel={m.member_profile_bio_counter({ count: length, max: MEMBER_BIO_MAX })}
          className={cn("shrink-0 text-[13px] tabular-nums leading-5", counterTone(length))}
        >
          {m.member_profile_bio_count({ count: length, max: MEMBER_BIO_MAX })}
        </Text>
      </View>
    </View>
  );
};
