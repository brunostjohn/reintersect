import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { Array } from "effect";
import { useState } from "react";
import { TextInput, View } from "react-native";

export const OTP_LENGTH = 6;

const GROUP_SIZE = OTP_LENGTH / 2;
const NON_DIGITS = /\D/g;
const TABULAR = { fontVariant: ["tabular-nums" as const] };
const HIDDEN_TEXT = { color: "transparent" };

const otpDigits = (text: string) => text.replace(NON_DIGITS, "").slice(0, OTP_LENGTH);

export interface OtpCodeFieldProps {
  value: string;
  onChangeText: (code: string) => void;
  invalid: boolean;
  testID?: string;
}

interface OtpSlotProps {
  slot: number;
  value: string;
  active: boolean;
  invalid: boolean;
}

const OtpSlot = ({ slot, value, active, invalid }: OtpSlotProps) => {
  const position = slot % GROUP_SIZE;

  return (
    <View
      className={cn(
        "h-12 flex-1 items-center justify-center border-y border-r",
        invalid ? "border-destructive" : "border-input",
        position === 0 && "rounded-l-lg border-l",
        position === GROUP_SIZE - 1 && "rounded-r-lg",
      )}
    >
      <Text className="font-medium text-xl" style={TABULAR}>
        {value.charAt(slot)}
      </Text>
      {active ? (
        <View
          className={cn(
            "absolute -inset-px border-2 border-foreground",
            position === 0 && "rounded-l-lg",
            position === GROUP_SIZE - 1 && "rounded-r-lg",
          )}
        />
      ) : null}
    </View>
  );
};

interface OtpGroupProps {
  start: number;
  value: string;
  activeSlot: number;
  invalid: boolean;
}

const OtpGroup = ({ start, value, activeSlot, invalid }: OtpGroupProps) => (
  <View className="flex-1 flex-row">
    {Array.makeBy(GROUP_SIZE, (offset) => start + offset).map((slot) => (
      <OtpSlot
        key={slot}
        slot={slot}
        value={value}
        active={slot === activeSlot}
        invalid={invalid}
      />
    ))}
  </View>
);

export const OtpCodeField = ({ value, onChangeText, invalid, testID }: OtpCodeFieldProps) => {
  const [focused, setFocused] = useState(false);
  const activeSlot = focused && !invalid ? Math.min(value.length, OTP_LENGTH - 1) : -1;

  return (
    <View className="h-12 w-full">
      <View
        pointerEvents="none"
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
        className="h-12 flex-row items-center"
      >
        <OtpGroup start={0} value={value} activeSlot={activeSlot} invalid={invalid} />
        <View className="mx-3 size-1 rounded-full bg-foreground" />
        <OtpGroup start={GROUP_SIZE} value={value} activeSlot={activeSlot} invalid={invalid} />
      </View>
      <TextInput
        testID={testID}
        value={value}
        onChangeText={(text) => onChangeText(otpDigits(text))}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        autoFocus
        caretHidden
        keyboardType="number-pad"
        textContentType="oneTimeCode"
        autoComplete="one-time-code"
        accessibilityLabel={m.auth_otp_label()}
        selectionColor="transparent"
        className="absolute inset-0 font-sans text-[20px]"
        style={HIDDEN_TEXT}
      />
    </View>
  );
};
