import type { ReactNode } from "react";
import type { NativeMenuItem } from "@/components/native/types";
import { m } from "@reintersect/copy/messages";
import { hslWithAlpha } from "@reintersect/ui-react-native";
import { Array } from "effect";
import { Calendar } from "lucide-react-native";
import { useState } from "react";
import { Platform, View } from "react-native";
import { BlockDropdown } from "@/components/blocks/core/BlockDropdown";
import { Icon } from "@/components/native/Icon";
import { useResolvedScheme, useTheme } from "@/hooks/useTheme";
import { clockTime, isSameCalendarDay } from "@/lib/calendarTime";
import { haptics } from "@/lib/haptics";
import { loadOptionalModule } from "@/lib/optionalNativeModule";
import { ControlBox } from "./Field";

type SwiftUIModule = typeof import("@expo/ui/swift-ui");
type SwiftUIModifiersModule = typeof import("@expo/ui/swift-ui/modifiers");

const SwiftUI =
  Platform.OS === "ios"
    ? loadOptionalModule("ExpoUI", () => ({
        modifiers: require("@expo/ui/swift-ui/modifiers") as SwiftUIModifiersModule,
        ui: require("@expo/ui/swift-ui") as SwiftUIModule,
      }))
    : null;

export const DEFAULT_HOUR = 17;

const FALLBACK_DAYS = 60;
const SLOT_MINUTES = 15;
const SLOTS_PER_DAY = (24 * 60) / SLOT_MINUTES;

const DATE_FORMAT = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });

const DAY_FORMAT = new Intl.DateTimeFormat(undefined, {
  weekday: "short",
  month: "short",
  day: "numeric",
});

const TIME_PLACEHOLDER = clockTime(new Date(2000, 0, 1, DEFAULT_HOUR));

type PickerPart = "date" | "time";

export interface DateControlsProps {
  readonly label: string;
  readonly value: Date | null;
  readonly min: Date | undefined;
  readonly dateOnly: boolean;
  readonly disabled: boolean;
  readonly invalid: boolean;
  readonly trailing: ReactNode;
  readonly onPickDay: (day: Date) => void;
  readonly onPickTime: (time: Date) => void;
}

interface BoxOptions {
  readonly expanded?: boolean;
  readonly onPress?: () => void;
}

const DateBox = ({
  label,
  value,
  disabled,
  invalid,
  expanded,
  onPress,
}: DateControlsProps & BoxOptions) => (
  <ControlBox
    label={label}
    text={value === null ? undefined : DATE_FORMAT.format(value)}
    placeholder={m.integration_blocks_interactive_date_placeholder()}
    disabled={disabled}
    invalid={invalid}
    expanded={expanded}
    leading={<Icon icon={Calendar} size={14} tone="secondary" />}
    onPress={onPress}
  />
);

interface TimeBoxProps extends BoxOptions {
  readonly value: Date;
  readonly disabled: boolean;
  readonly invalid: boolean;
}

const TimeBox = ({ value, disabled, invalid, expanded, onPress }: TimeBoxProps) => (
  <ControlBox
    label={m.integration_blocks_interactive_time_label()}
    text={clockTime(value)}
    placeholder={TIME_PLACEHOLDER}
    disabled={disabled}
    invalid={invalid}
    expanded={expanded}
    onPress={onPress}
  />
);

const NativeDateControls = (props: DateControlsProps) => {
  const scheme = useResolvedScheme();
  const theme = useTheme();
  const [open, setOpen] = useState<PickerPart | null>(null);

  if (!SwiftUI) return null;

  const { Host, DatePicker } = SwiftUI.ui;
  const { datePickerStyle, labelsHidden, tint } = SwiftUI.modifiers;
  const { label, value, min, dateOnly, trailing, onPickDay, onPickTime } = props;
  const toggle = (part: PickerPart) => {
    haptics.tap();
    setOpen(open === part ? null : part);
  };

  return (
    <>
      <View className="min-w-0 flex-row flex-wrap items-center gap-2">
        <DateBox {...props} expanded={open === "date"} onPress={() => toggle("date")} />
        {dateOnly || value === null ? null : (
          <TimeBox
            value={value}
            disabled={props.disabled}
            invalid={props.invalid}
            expanded={open === "time"}
            onPress={() => toggle("time")}
          />
        )}
        {trailing}
      </View>
      {open === "date" ? (
        <Host matchContents={{ vertical: true }} colorScheme={scheme}>
          <DatePicker
            title={label}
            selection={value ?? undefined}
            range={{ start: min }}
            displayedComponents={["date"]}
            onDateChange={(date) => {
              setOpen(null);
              onPickDay(date);
            }}
            modifiers={[
              datePickerStyle("graphical"),
              labelsHidden(),
              tint(hslWithAlpha(theme.foreground, 1)),
            ]}
          />
        </Host>
      ) : null}
      {open === "time" && value !== null ? (
        <Host matchContents={{ vertical: true }} colorScheme={scheme}>
          <DatePicker
            title={m.integration_blocks_interactive_time_label()}
            selection={value}
            displayedComponents={["hourAndMinute"]}
            onDateChange={onPickTime}
            modifiers={[datePickerStyle("wheel"), labelsHidden()]}
          />
        </Host>
      ) : null}
    </>
  );
};

const timeSlots = (day: Date, onPickTime: (time: Date) => void) =>
  Array.makeBy(SLOTS_PER_DAY, (index): NativeMenuItem => {
    const time = new Date(
      day.getFullYear(),
      day.getMonth(),
      day.getDate(),
      0,
      index * SLOT_MINUTES,
    );

    return {
      label: clockTime(time),
      checked: clockTime(time) === clockTime(day),
      onPress: () => onPickTime(time),
    };
  });

interface FallbackTimeBoxProps extends TimeBoxProps {
  readonly onPickTime: (time: Date) => void;
}

const FallbackTimeBox = ({ value, disabled, invalid, onPickTime }: FallbackTimeBoxProps) =>
  disabled ? (
    <TimeBox value={value} disabled={disabled} invalid={invalid} />
  ) : (
    <BlockDropdown items={timeSlots(value, onPickTime)}>
      <TimeBox value={value} disabled={disabled} invalid={invalid} />
    </BlockDropdown>
  );

const FallbackDateControls = (props: DateControlsProps) => {
  const { value, min, dateOnly, disabled, invalid, trailing, onPickDay, onPickTime } = props;
  const first = min ?? new Date();
  const dayItems = Array.makeBy(FALLBACK_DAYS, (index): NativeMenuItem => {
    const day = new Date(first.getFullYear(), first.getMonth(), first.getDate() + index, 12);

    return {
      label: DAY_FORMAT.format(day),
      checked: value !== null && isSameCalendarDay(day, value),
      onPress: () => onPickDay(day),
    };
  });
  const dateBox = disabled ? (
    <DateBox {...props} />
  ) : (
    <BlockDropdown items={dayItems}>
      <DateBox {...props} />
    </BlockDropdown>
  );

  return (
    <View className="min-w-0 flex-row flex-wrap items-center gap-2">
      {dateBox}
      {dateOnly || value === null ? null : (
        <FallbackTimeBox
          value={value}
          disabled={disabled}
          invalid={invalid}
          onPickTime={onPickTime}
        />
      )}
      {trailing}
    </View>
  );
};

export const DateControls = SwiftUI ? NativeDateControls : FallbackDateControls;
