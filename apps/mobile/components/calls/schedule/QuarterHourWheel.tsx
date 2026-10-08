import { Array } from "effect";
import { Platform } from "react-native";
import { useResolvedScheme } from "@/hooks/useTheme";
import { clockTime } from "@/lib/calendarTime";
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

const QUARTERS = [0, 15, 30, 45] as const;
const QUARTER_MINUTES = 15;
const WHEEL_WIDTH = 76;
const SAMPLE_YEAR = 2020;
const AFTERNOON_HOUR = 13;
const MORNING_HOUR = 9;
const HALF_DAY = 12;

const uses24Hours = clockTime(new Date(SAMPLE_YEAR, 0, 1, AFTERNOON_HOUR)).includes(
  String(AFTERNOON_HOUR),
);

const PERIOD_FORMAT = new Intl.DateTimeFormat(undefined, {
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

const periodLabel = (hour: number) =>
  PERIOD_FORMAT.format(new Date(SAMPLE_YEAR, 0, 1, hour))
    .replace(/\d+[:.]?\d*/g, "")
    .trim();

interface WheelOption {
  readonly value: number;
  readonly label: string;
}

const PERIODS: readonly WheelOption[] = [
  { value: 0, label: periodLabel(MORNING_HOUR) },
  { value: HALF_DAY, label: periodLabel(MORNING_HOUR + HALF_DAY) },
];

const HOURS_24 = Array.makeBy(24, (hour) => ({
  value: hour,
  label: String(hour).padStart(2, "0"),
}));

const HOURS_12 = Array.makeBy(HALF_DAY, (index) => ({
  value: index,
  label: String(index === 0 ? HALF_DAY : index),
}));

const MINUTES = QUARTERS.map((minute) => ({
  value: minute,
  label: String(minute).padStart(2, "0"),
}));

export interface QuarterHourWheelProps {
  startMs: number;
  onChange: (startMs: number) => void;
}

export const QuarterHourWheel = ({ startMs, onChange }: QuarterHourWheelProps) => {
  const scheme = useResolvedScheme();

  if (!SwiftUI) return null;

  const { Host, HStack, Picker, Text } = SwiftUI.ui;
  const { clipped, frame, monospacedDigit, pickerStyle, tag } = SwiftUI.modifiers;
  const start = new Date(startMs);
  const hour = start.getHours();
  const minute = QUARTERS[Math.floor(start.getMinutes() / QUARTER_MINUTES)] ?? 0;
  const period = hour >= HALF_DAY ? HALF_DAY : 0;

  const pick = (nextHour: number, nextMinute: number) =>
    onChange(
      new Date(
        start.getFullYear(),
        start.getMonth(),
        start.getDate(),
        nextHour,
        nextMinute,
      ).getTime(),
    );

  const wheel = (
    options: readonly WheelOption[],
    selection: number,
    onSelect: (value: number) => void,
  ) => (
    <Picker
      selection={selection}
      onSelectionChange={(value: number) => onSelect(value)}
      modifiers={[pickerStyle("wheel"), frame({ width: WHEEL_WIDTH }), clipped()]}
    >
      {options.map((option) => (
        <Text key={option.value} modifiers={[tag(option.value), monospacedDigit()]}>
          {option.label}
        </Text>
      ))}
    </Picker>
  );

  return (
    <Host matchContents={{ vertical: true }} colorScheme={scheme}>
      <HStack spacing={0}>
        {uses24Hours
          ? wheel(HOURS_24, hour, (next) => pick(next, minute))
          : wheel(HOURS_12, hour % HALF_DAY, (next) => pick(next + period, minute))}
        {wheel(MINUTES, minute, (next) => pick(hour, next))}
        {uses24Hours
          ? null
          : wheel(PERIODS, period, (next) => pick((hour % HALF_DAY) + next, minute))}
      </HStack>
    </Host>
  );
};
