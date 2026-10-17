import type { TextInputProps } from "react-native";
import { cn, Text } from "@reintersect/ui-react-native";
import { Either } from "effect";
import { View } from "react-native";
import { TextField } from "@/components/native/TextField";
import { useAutosave } from "./useAutosave";

const identity = (value: string) => value;

type AutosaveInputProps = Pick<
  TextInputProps,
  "autoCapitalize" | "autoComplete" | "keyboardType" | "placeholder" | "textContentType"
>;

export interface AutosaveFieldProps extends AutosaveInputProps {
  label: string;
  value: string;
  hint?: string;
  failure?: string;
  sharedLine?: boolean;
  testID?: string;
  validate?: (value: string) => string | undefined;
  onSave: (value: string) => void;
}

export const AutosaveField = ({
  label,
  value,
  hint,
  failure,
  sharedLine = false,
  testID,
  validate,
  onSave,
  ...inputProps
}: AutosaveFieldProps) => {
  const field = useAutosave({
    value,
    toDraft: identity,
    key: identity,
    onSave,
    parse: (draft) => {
      const next = draft.trim();
      const problem = validate?.(next);

      return problem === undefined ? Either.right(next) : Either.left(problem);
    },
  });
  const message = field.invalid ?? failure;

  return (
    <View className="min-w-0">
      <Text className="font-medium text-sm">{label}</Text>
      <TextField
        testID={testID}
        accessibilityLabel={label}
        accessibilityHint={message ?? hint}
        value={field.draft}
        onChangeText={field.onChangeText}
        onFocus={field.onFocus}
        onBlur={field.onBlur}
        invalid={message !== undefined}
        autoCorrect={false}
        returnKeyType="done"
        containerClassName="mt-1.5"
        {...inputProps}
      />
      {sharedLine && message === undefined ? null : (
        <Text
          accessibilityLiveRegion={message ? "polite" : undefined}
          className={cn(
            "min-h-6 pt-1 text-[13px] leading-5",
            message ? "text-destructive" : "text-muted-foreground",
          )}
        >
          {message ?? hint ?? ""}
        </Text>
      )}
    </View>
  );
};
