import type { NodeRendererProps } from "@reintersect/tiptap/react-native";
import { m } from "@reintersect/copy/messages";
import { DateTimePickerAttrsSchema } from "@reintersect/tiptap/isomorphic/blockUi";
import {
  compareBlockDates,
  decodeAttrs,
  formatBlockDate,
  formatBoundary,
  parseBlockDate,
} from "@reintersect/tiptap/isomorphic/blockUiView";
import { Text } from "@reintersect/ui-react-native";
import { Option } from "effect";
import { useMemo } from "react";
import { Pressable, View } from "react-native";
import { useBlockForm, useBlockSession, useBlockStore } from "@/components/blocks/core/context";
import { ControlFootnote } from "@/components/blocks/core/feedback";
import { DateControls, DEFAULT_HOUR } from "./DateControls";
import { FieldError, FieldLabel } from "./Field";

interface RangeErrorOptions {
  readonly next: Date;
  readonly min: Date | undefined;
  readonly max: Date | undefined;
  readonly dateOnly: boolean;
}

const rangeError = ({ next, min, max, dateOnly }: RangeErrorOptions) => {
  if (min && compareBlockDates(next, min, dateOnly) < 0) {
    return m.integration_blocks_interactive_date_too_early({
      date: formatBoundary(min, dateOnly),
    });
  }
  if (max && compareBlockDates(next, max, dateOnly) > 0) {
    return m.integration_blocks_interactive_date_too_late({
      date: formatBoundary(max, dateOnly),
    });
  }
  return undefined;
};

export const UiDateTimePicker = ({ node }: NodeRendererProps) => {
  const field = useMemo(
    () => Option.getOrUndefined(decodeAttrs(DateTimePickerAttrsSchema, node.attrs)),
    [node],
  );
  const session = useBlockSession();
  const store = useBlockStore();
  const form = useBlockForm();
  const { mode } = session;

  if (!field || mode.kind === "static") return null;

  const { writable } = session;
  const dateOnly = field.mode === "date";
  const stored = store.has(field.input) ? store.option(field.input) : field.value;
  const value = parseBlockDate(stored) ?? null;
  const min = parseBlockDate(field.min);
  const max = parseBlockDate(field.max);
  const error = store.error(field.input);

  const change = (next: Date) => {
    if (!writable) return;

    const problem = rangeError({ next, min, max, dateOnly });

    store.set(field.input, formatBlockDate(next, dateOnly));
    if (problem) store.setErrors({ [field.input]: problem });
  };

  const clear =
    value && !field.required && writable ? (
      <Pressable
        accessibilityRole="button"
        onPress={() => store.set(field.input, null)}
        className="h-10 justify-center rounded-md px-2.5 active:bg-foreground/[0.05]"
      >
        <Text className="text-[13px] text-muted-foreground">{m.common_actions_clear()}</Text>
      </Pressable>
    ) : null;

  return (
    <View className="min-w-0">
      <View className="min-w-0 gap-1.5">
        <FieldLabel label={field.label} />
        <DateControls
          label={field.label}
          value={value}
          min={min}
          dateOnly={dateOnly}
          disabled={!writable}
          invalid={error !== undefined}
          trailing={clear}
          onPickDay={(day) =>
            change(
              new Date(
                day.getFullYear(),
                day.getMonth(),
                day.getDate(),
                value?.getHours() ?? DEFAULT_HOUR,
                value?.getMinutes() ?? 0,
              ),
            )
          }
          onPickTime={(time) => {
            if (value) {
              change(
                new Date(
                  value.getFullYear(),
                  value.getMonth(),
                  value.getDate(),
                  time.getHours(),
                  time.getMinutes(),
                ),
              );
            }
          }}
        />
        <FieldError error={error} />
      </View>
      <ControlFootnote reason={mode.kind === "cannot-act" && !form ? mode.reason : undefined} />
    </View>
  );
};
