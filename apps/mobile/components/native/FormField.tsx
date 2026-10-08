import type { ReactNode } from "react";
import { cn, Text } from "@reintersect/ui-react-native";
import { View } from "react-native";

export interface FormFieldProps {
  label?: string;
  helper?: string;
  error?: string;
  children: ReactNode;
  className?: string;
  testID?: string;
}

export const FormField = ({
  label,
  helper,
  error,
  children,
  className,
  testID,
}: FormFieldProps) => (
  <View testID={testID} className={cn("mx-4 mt-6", className)}>
    {label === undefined ? null : (
      <Text className="mb-2 font-medium text-[15px] leading-5">{label}</Text>
    )}
    {children}
    {helper === undefined ? null : (
      <Text className="mt-2 text-[13px] text-muted-foreground leading-[18px]">{helper}</Text>
    )}
    {error === undefined ? null : (
      <Text
        accessibilityLiveRegion="polite"
        className="mt-2 text-[13px] text-destructive leading-[18px]"
      >
        {error}
      </Text>
    )}
  </View>
);

export interface FormSectionProps {
  title?: string;
  children: ReactNode;
  className?: string;
}

export const FormSection = ({ title, children, className }: FormSectionProps) => (
  <View className={cn("mt-8", className)}>
    {title === undefined ? null : (
      <Text
        accessibilityRole="header"
        className="mx-4 mb-1 font-medium text-[13px] text-muted-foreground leading-[18px]"
      >
        {title}
      </Text>
    )}
    {children}
  </View>
);
