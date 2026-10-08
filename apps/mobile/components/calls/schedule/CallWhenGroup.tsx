import type { LucideIcon } from "lucide-react-native";
import { m } from "@reintersect/copy/messages";
import { cn, hslWithAlpha, Text } from "@reintersect/ui-react-native";
import { Array, Duration } from "effect";
import { CalendarDays, Clock } from "lucide-react-native";
import { useState } from "react";
import { Platform, Pressable, View } from "react-native";
import { formatDurationMinutes } from "@/components/calls/callFormat";
import { QuarterHourWheel } from "@/components/calls/schedule/QuarterHourWheel";
import { CALL_DURATION_OPTIONS } from "@/components/calls/schedule/scheduleCallFields";
import { FormField } from "@/components/native/FormField";
import { Icon } from "@/components/native/Icon";
import { SelectField, selectOptionItems } from "@/components/SelectField";
import { useResolvedScheme, useTheme } from "@/hooks/useTheme";
import { clockTime } from "@/lib/calendarTime";
import { haptics } from "@/lib/haptics";
import { loadOptionalModule } from "@/lib/optionalNativeModule";

type SwiftUIModule = typeof import("@expo/ui/swift-ui");
type SwiftUIModifiersModule = typeof import("@expo/ui/swift-ui/modifiers");

const SwiftUI =
  Platform.OS === "ios"
    ? loadOptionalModule("ExpoUI", () => ({
        modifiers: require("@expo/ui/swift-ui/modifiers") as SwiftUIModifiersModule,
        ui: require("@expo/ui/swift-ui") as SwiftUIModule,
      }))
    : null;

const DAY_MS = Duration.toMillis(Duration.days(1));
const STEP_MS = Duration.toMillis(Duration.minutes(15));
const FALLBACK_DAYS = 60;
const SLOTS_PER_DAY = DAY_MS / STEP_MS;

interface StartPickerProps {
  startMs: number;
  minMs: number;
  onChange: (startMs: number) => void;
  invalid?: boolean;
}

type PickerPart = "date" | "hourAndMinute";

const DATE_FORMAT = new Intl.DateTimeFormat(undefined, {
  weekday: "short",
  month: "short",
  day: "numeric",
});

interface PickerFieldProps {
  icon: LucideIcon;
  label: string;
  value: string;
  open: boolean;
  invalid: boolean;
  onPress: () => void;
  testID: string;
}

const PickerField = ({ icon, label, value, open, invalid, onPress, testID }: PickerFieldProps) => (
  <Pressable
    testID={testID}
    accessibilityRole="button"
    accessibilityLabel={label}
    accessibilityValue={{ text: value }}
    accessibilityState={{ expanded: open }}
    onPress={onPress}
    className={cn(
      "h-11 flex-1 flex-row items-center gap-2.5 rounded-md border px-3 active:bg-accent",
      open ? "border-foreground/40" : "border-input",
      invalid && "border-destructive",
    )}
  >
    <Icon icon={icon} size={16} tone="secondary" />
    <Text numberOfLines={1} className="min-w-0 flex-1 font-sans text-[16px] text-foreground">
      {value}
    </Text>
  </Pressable>
);

const NativeStartPicker = ({ startMs, minMs, onChange, invalid = false }: StartPickerProps) => {
  const scheme = useResolvedScheme();
  const theme = useTheme();
  const [open, setOpen] = useState<PickerPart | null>(null);

  if (!SwiftUI) return null;

  const { Host, DatePicker } = SwiftUI.ui;
  const { datePickerStyle, labelsHidden, tint } = SwiftUI.modifiers;
  const toggle = (part: PickerPart) => {
    haptics.tap();
    setOpen(open === part ? null : part);
  };

  return (
    <>
      <View className="flex-row gap-3">
        <PickerField
          testID="scheduleCallDate"
          icon={CalendarDays}
          label={m.calls_schedule_date_label()}
          value={DATE_FORMAT.format(startMs)}
          open={open === "date"}
          invalid={invalid}
          onPress={() => toggle("date")}
        />
        <PickerField
          testID="scheduleCallClock"
          icon={Clock}
          label={m.calls_schedule_time_label()}
          value={clockTime(startMs)}
          open={open === "hourAndMinute"}
          invalid={invalid}
          onPress={() => toggle("hourAndMinute")}
        />
      </View>
      {open === "date" ? (
        <Host matchContents={{ vertical: true }} colorScheme={scheme}>
          <DatePicker
            title={m.calls_schedule_date_label()}
            selection={new Date(startMs)}
            range={{ start: new Date(minMs) }}
            displayedComponents={["date"]}
            onDateChange={(date) => onChange(date.getTime())}
            modifiers={[
              datePickerStyle("graphical"),
              labelsHidden(),
              tint(hslWithAlpha(theme.foreground, 1)),
            ]}
          />
        </Host>
      ) : null}
      {open === "hourAndMinute" ? <QuarterHourWheel startMs={startMs} onChange={onChange} /> : null}
    </>
  );
};

const startOfDay = (ms: number) => {
  const date = new Date(ms);

  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
};

const FallbackStartPicker = ({ startMs, minMs, onChange }: StartPickerProps) => {
  const day = startOfDay(startMs);
  const offset = startMs - day;
  const firstDay = startOfDay(minMs);
  const days = Array.makeBy(FALLBACK_DAYS, (index) =>
    startOfDay(firstDay + index * DAY_MS + DAY_MS / 2),
  );
  const slots = Array.makeBy(SLOTS_PER_DAY, (index) => index * STEP_MS);

  return (
    <>
      <SelectField label={m.calls_schedule_date_label()} value={DATE_FORMAT.format(day)}>
        {selectOptionItems({
          options: days.map((value) => ({
            value: String(value),
            label: DATE_FORMAT.format(value),
          })),
          value: String(day),
          onChange: (value) => onChange(Number(value) + offset),
        })}
      </SelectField>
      <SelectField label={m.calls_schedule_time_label()} value={clockTime(startMs)}>
        {selectOptionItems({
          options: slots.map((value) => ({
            value: String(value),
            label: clockTime(day + value),
          })),
          value: String(offset),
          onChange: (value) => onChange(day + Number(value)),
        })}
      </SelectField>
    </>
  );
};

export interface CallWhenGroupProps extends StartPickerProps {
  durationMinutes: number;
  onDurationChange: (minutes: number) => void;
  error?: string;
  timeZoneNote: string;
}

export const CallWhenGroup = ({
  durationMinutes,
  onDurationChange,
  error,
  timeZoneNote,
  ...picker
}: CallWhenGroupProps) => (
  <>
    {SwiftUI ? (
      <FormField testID="scheduleCallTime" label={m.calls_schedule_time_label()} error={error}>
        <NativeStartPicker {...picker} invalid={error !== undefined} />
        <Text className="mt-2 text-[13px] text-muted-foreground leading-[18px]">
          {timeZoneNote}
        </Text>
      </FormField>
    ) : (
      <>
        <FallbackStartPicker {...picker} />
        <Text className="mx-4 mt-2 text-[13px] text-muted-foreground leading-[18px]">
          {timeZoneNote}
        </Text>
        {error === undefined ? null : (
          <Text className="mx-4 mt-2 text-[13px] text-destructive leading-[18px]">{error}</Text>
        )}
      </>
    )}
    <SelectField
      testID="scheduleCallLength"
      label={m.calls_schedule_length_label()}
      value={formatDurationMinutes(durationMinutes)}
    >
      {selectOptionItems({
        options: CALL_DURATION_OPTIONS.map((minutes) => ({
          value: String(minutes),
          label: formatDurationMinutes(minutes),
        })),
        value: String(durationMinutes),
        onChange: (value) => onDurationChange(Number(value)),
      })}
    </SelectField>
  </>
);
