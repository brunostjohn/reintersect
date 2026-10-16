import type { NodeRendererProps } from "@reintersect/tiptap/react-native";
import { m } from "@reintersect/copy/messages";
import { TextInputAttrsSchema } from "@reintersect/tiptap/isomorphic/blockUi";
import { decodeAttrs } from "@reintersect/tiptap/isomorphic/blockUiView";
import { cn, Input, Text, Textarea } from "@reintersect/ui-react-native";
import { Option } from "effect";
import { useMemo } from "react";
import { View } from "react-native";
import { useBlockForm, useBlockSession, useBlockStore } from "@/components/blocks/core/context";
import { ControlFootnote } from "@/components/blocks/core/feedback";
import { FieldError, FieldLabel } from "./Field";

const COUNTER_SHARE = 0.8;

export const UiTextInput = ({ node }: NodeRendererProps) => {
  const field = useMemo(
    () => Option.getOrUndefined(decodeAttrs(TextInputAttrsSchema, node.attrs)),
    [node],
  );
  const session = useBlockSession();
  const store = useBlockStore();
  const form = useBlockForm();
  const { mode } = session;

  if (!field || mode.kind === "static") return null;

  const { writable } = session;
  const value = store.text(field.input) ?? field.value ?? "";
  const error = store.error(field.input);
  const nearLimit =
    field.maxLength !== undefined && value.length >= Math.floor(field.maxLength * COUNTER_SHARE);
  const Control = field.multiline ? Textarea : Input;

  return (
    <View className="min-w-0">
      <View className="min-w-0 gap-1.5">
        <View className="min-w-0 flex-row items-center justify-between gap-2">
          <FieldLabel label={field.label} />
          {nearLimit && field.maxLength !== undefined ? (
            <Text className="ml-auto text-muted-foreground text-xs tabular-nums">
              {m.integration_blocks_interactive_text_count({
                count: value.length,
                max: field.maxLength,
              })}
            </Text>
          ) : null}
        </View>
        <Control
          testID={`textInput-${field.input}`}
          value={value}
          placeholder={field.placeholder}
          maxLength={field.maxLength}
          editable={writable}
          accessibilityLabel={field.label}
          className={cn(
            "px-2.5",
            !field.multiline && "h-10",
            error !== undefined && "border-destructive",
          )}
          onChangeText={(next) => {
            if (writable) store.set(field.input, next);
          }}
        />
        <FieldError error={error} />
      </View>
      <ControlFootnote reason={mode.kind === "cannot-act" && !form ? mode.reason : undefined} />
    </View>
  );
};
