import type { ReactNode } from "react";
import { cn, TEXTAREA_MIN_HEIGHT, Text } from "@reintersect/ui-react-native";
import { useRef } from "react";
import { TextInput, type TextInputProps, View } from "react-native";
import { useResolvedScheme, useTheme } from "@/hooks/useTheme";

export interface TextFieldProps extends TextInputProps {
  prefix?: string;
  leading?: ReactNode;
  trailing?: ReactNode;
  invalid?: boolean;
  containerClassName?: string;
}

export const TextField = ({
  prefix,
  leading,
  trailing,
  invalid = false,
  multiline = false,
  editable,
  className,
  containerClassName,
  style,
  selectTextOnFocus,
  onFocus,
  ...props
}: TextFieldProps) => {
  const theme = useTheme();
  const scheme = useResolvedScheme();
  const input = useRef<TextInput>(null);
  const multilineStyle = multiline ? { minHeight: TEXTAREA_MIN_HEIGHT } : undefined;

  const focus: TextInputProps["onFocus"] = (event) => {
    onFocus?.(event);
    const text = props.value ?? props.defaultValue;
    if (selectTextOnFocus && text) input.current?.setSelection(0, text.length);
  };

  return (
    <View
      style={multilineStyle}
      className={cn(
        "flex-row gap-2 rounded-md border bg-transparent px-3",
        multiline ? "items-start" : "h-11 items-center",
        invalid ? "border-destructive" : "border-input",
        editable === false && "opacity-50",
        containerClassName,
      )}
    >
      {leading}
      {prefix === undefined ? null : (
        <Text
          className={cn("font-sans text-[16px] text-muted-foreground", multiline && "pt-3")}
          importantForAccessibility="no"
        >
          {prefix}
        </Text>
      )}
      <TextInput
        placeholderTextColor={theme.mutedForeground}
        selectionColor={theme.foreground}
        cursorColor={theme.foreground}
        keyboardAppearance={scheme}
        editable={editable}
        multiline={multiline}
        scrollEnabled={multiline ? false : undefined}
        textAlignVertical={multiline ? "top" : "center"}
        className={cn(
          "min-w-0 flex-1 font-sans text-[16px] text-foreground",
          multiline ? "py-3" : "h-11 py-0",
          className,
        )}
        style={[multilineStyle, style]}
        {...props}
        ref={input}
        selectTextOnFocus={selectTextOnFocus}
        onFocus={focus}
      />
      {trailing}
    </View>
  );
};
