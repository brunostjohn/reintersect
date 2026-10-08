import { useColorScheme } from "nativewind";
import { Platform, TextInput, type TextInputProps } from "react-native";
import { NATIVE_FIELD_TEXT } from "#components/ui/input.tsx";
import { cn } from "#lib/utils.ts";

const TEXTAREA_MIN_HEIGHT = 96;

function Textarea({
  className,
  multiline = true,
  numberOfLines = Platform.select({ web: 2, native: undefined }),
  placeholderClassName,
  style,
  ...props
}: TextInputProps & React.RefAttributes<TextInput>) {
  const { colorScheme } = useColorScheme();

  return (
    <TextInput
      keyboardAppearance={colorScheme ?? "default"}
      className={cn(
        "border-input flex w-full flex-row rounded-md border bg-transparent px-3",
        Platform.select({
          native: cn(NATIVE_FIELD_TEXT, "min-h-24 pt-3 pb-3"),
          web: "text-foreground dark:bg-input/30 min-h-16 py-2 text-base shadow-sm shadow-black/5 md:text-sm placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-ring/50 aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive field-sizing-content resize-y outline-none transition-[color,box-shadow] focus-visible:ring-[3px] disabled:cursor-not-allowed",
        }),
        props.editable === false && "opacity-50",
        className,
      )}
      placeholderClassName={cn("text-muted-foreground", placeholderClassName)}
      multiline={multiline}
      numberOfLines={numberOfLines}
      scrollEnabled={false}
      textAlignVertical="top"
      style={[{ minHeight: TEXTAREA_MIN_HEIGHT }, style]}
      {...props}
    />
  );
}

export { TEXTAREA_MIN_HEIGHT, Textarea };
