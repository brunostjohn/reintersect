import type { ReactNode } from "react";
import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { View } from "react-native";
import { GLASS_SHEET_GRABBER_CLEARANCE } from "@/components/native/GlassSheet";
import { SettingsButton } from "@/components/settings/SettingsButton";

export type CloseThen = (next: () => void) => void;

export interface CardFrameProps {
  className?: string;
  children: ReactNode;
}

export const CardFrame = ({ className, children }: CardFrameProps) => (
  <View className={cn("overflow-hidden rounded-xl bg-primary-foreground", className)}>
    {children}
    <View
      pointerEvents="none"
      className="absolute inset-0 rounded-xl border border-card-foreground/15"
    />
  </View>
);

export interface CardMessageProps {
  message: string;
  onRetry?: () => void;
}

export const CardMessage = ({ message, onRetry }: CardMessageProps) => (
  <View
    className="items-start gap-3 px-4 pb-4"
    style={{ paddingTop: GLASS_SHEET_GRABBER_CLEARANCE }}
  >
    <Text className="text-[13px] text-muted-foreground leading-5">{message}</Text>
    {onRetry ? (
      <SettingsButton label={m.common_actions_try_again()} size="sm" onPress={onRetry} />
    ) : null}
  </View>
);
