import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { Pressable, View } from "react-native";
import { haptics } from "@/lib/haptics";

export interface BillingPeriodPickerProps {
  annual: boolean;
  onChange: (annual: boolean) => void;
}

const SEGMENT_HIT_SLOP = { bottom: 4, top: 4 };

interface Segment {
  annual: boolean;
  label: string;
}

export const BillingPeriodPicker = ({ annual, onChange }: BillingPeriodPickerProps) => {
  const segments: readonly Segment[] = [
    { annual: false, label: m.billing_signup_billed_monthly_tab() },
    { annual: true, label: m.billing_signup_billed_annually_tab() },
  ];

  return (
    <View accessibilityRole="radiogroup" className="h-9 flex-row rounded-full bg-muted p-0.5">
      {segments.map((segment) => {
        const selected = segment.annual === annual;
        return (
          <Pressable
            key={segment.label}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected }}
            hitSlop={SEGMENT_HIT_SLOP}
            onPress={() => {
              if (selected) return;
              haptics.select();
              onChange(segment.annual);
            }}
            className={cn(
              "flex-1 items-center justify-center rounded-full",
              selected && "bg-background",
            )}
          >
            <Text
              className={cn("text-subhead", selected ? "font-semibold" : "text-muted-foreground")}
            >
              {segment.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
};
