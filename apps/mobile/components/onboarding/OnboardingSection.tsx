import type { ReactNode } from "react";
import { Text } from "@reintersect/ui-react-native";
import { Children, Fragment, isValidElement } from "react";
import { View } from "react-native";

export interface OnboardingSectionProps {
  title?: string;
  description?: string;
  footer?: string;
  children: ReactNode;
}

export const OnboardingSectionHeader = ({
  title,
  description,
}: {
  title: string;
  description?: string;
}) => (
  <View className="gap-0.5">
    <Text accessibilityRole="header" className="font-medium text-sm">
      {title}
    </Text>
    {description === undefined ? null : (
      <Text className="text-[13px] text-muted-foreground leading-[18px]">{description}</Text>
    )}
  </View>
);

export const OnboardingSection = ({
  title,
  description,
  footer,
  children,
}: OnboardingSectionProps) => (
  <View className="gap-3">
    {title === undefined ? null : (
      <OnboardingSectionHeader title={title} description={description} />
    )}
    <View
      className="overflow-hidden rounded-xl border border-muted-foreground/25"
      style={{ borderCurve: "continuous" }}
    >
      {Children.toArray(children).map((child, index) => (
        <Fragment key={isValidElement(child) ? child.key : index}>
          {index === 0 ? null : <View className="h-px bg-border" />}
          {child}
        </Fragment>
      ))}
    </View>
    {footer === undefined ? null : (
      <Text className="text-[13px] text-muted-foreground leading-[18px]">{footer}</Text>
    )}
  </View>
);
