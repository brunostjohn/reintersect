import type { ReactNode } from "react";
import type { ChatArchiveProvider } from "@/components/chatArchive/types";
import type { OnboardingStepSlug } from "@/components/onboarding/steps";
import { m } from "@reintersect/copy/messages";
import { Button, Text } from "@reintersect/ui-react-native";
import { useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AuthTextAction } from "@/components/auth/AuthTextAction";
import { OnboardingProgress } from "@/components/onboarding/OnboardingProgress";
import { OnboardingStepMark } from "@/components/onboarding/OnboardingStepMark";
import { useModalKeyboardOffset } from "@/hooks/useModalKeyboardOffset";
import { useTheme } from "@/hooks/useTheme";
import { ScrollEdgeEffect } from "@/modules/scroll-edge-effect";

export interface OnboardingStepAction {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
  testID?: string;
}

export interface OnboardingStepLayoutProps {
  steps: readonly OnboardingStepSlug[];
  current: OnboardingStepSlug;
  markProvider?: ChatArchiveProvider;
  title: string;
  description?: string;
  primary?: OnboardingStepAction;
  onSkip?: () => void;
  notice?: string | null;
  footer?: ReactNode;
  underNativeHeader?: boolean;
  testID?: string;
  children?: ReactNode;
}

const BOTTOM_GAP = 12;
const FOOTER_CLEARANCE = 32;
const FOOTER_STYLE = { bottom: 0, left: 0, position: "absolute", right: 0 } as const;

export const OnboardingStepLayout = ({
  steps,
  current,
  markProvider,
  title,
  description,
  primary,
  onSkip,
  notice,
  footer,
  underNativeHeader = false,
  testID,
  children,
}: OnboardingStepLayoutProps) => {
  const insets = useSafeAreaInsets();
  const theme = useTheme();
  const { keyboardShown, keyboardVerticalOffset, measureOffset, rootRef } =
    useModalKeyboardOffset();
  const [footerHeight, setFooterHeight] = useState(0);
  const busy = primary?.loading === true;

  return (
    <View ref={rootRef} onLayout={measureOffset} testID={testID} className="flex-1 bg-background">
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        keyboardVerticalOffset={keyboardVerticalOffset}
        className="flex-1"
      >
        <View className="flex-1">
          <ScrollView
            className="flex-1"
            contentInsetAdjustmentBehavior={underNativeHeader ? "automatic" : "never"}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
            contentContainerStyle={{
              paddingBottom: footerHeight + FOOTER_CLEARANCE,
              paddingTop: underNativeHeader ? 8 : insets.top + 16,
            }}
          >
            <View className="px-4">
              <OnboardingProgress steps={steps} current={current} />
            </View>
            <View className="mt-8 gap-2 px-4">
              <View className="flex-row items-center gap-3">
                <OnboardingStepMark step={current} provider={markProvider} />
                <Text
                  accessibilityRole="header"
                  className="flex-1 font-semibold text-2xl leading-8 tracking-tight"
                >
                  {title}
                </Text>
              </View>
              {description === undefined ? null : (
                <Text className="text-muted-foreground text-sm leading-5">{description}</Text>
              )}
            </View>
            {children === undefined ? null : <View className="mt-8 gap-6 px-4">{children}</View>}
            {notice ? (
              <Text accessibilityLiveRegion="polite" className="mx-4 mt-3 text-destructive text-sm">
                {notice}
              </Text>
            ) : null}
          </ScrollView>
          <ScrollEdgeEffect edge="bottom" floating pointerEvents="box-none" style={FOOTER_STYLE}>
            <View
              className="gap-1 px-4 pt-3"
              onLayout={(event) => setFooterHeight(event.nativeEvent.layout.height)}
              style={{
                paddingBottom: keyboardShown ? BOTTOM_GAP : Math.max(insets.bottom, BOTTOM_GAP),
              }}
            >
              {primary === undefined ? null : (
                <Button
                  testID={primary.testID}
                  variant="brand"
                  className="w-full"
                  disabled={primary.disabled === true || busy}
                  onPress={primary.onPress}
                >
                  {busy ? <ActivityIndicator color={theme.brandForeground} /> : null}
                  <Text>{primary.label}</Text>
                </Button>
              )}
              {onSkip === undefined ? null : (
                <AuthTextAction label={m.onboarding_step_skip()} disabled={busy} onPress={onSkip} />
              )}
              {footer}
            </View>
          </ScrollEdgeEffect>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
};
