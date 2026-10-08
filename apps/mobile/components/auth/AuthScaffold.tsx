import type { LucideIcon } from "lucide-react-native";
import type { ReactNode } from "react";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Logo } from "@/components/icons";
import { Icon } from "@/components/native/Icon";

export interface AuthScaffoldProps {
  subtitle?: string;
  title?: string;
  icon?: LucideIcon;
  hero?: ReactNode;
  footer?: ReactNode;
  testID?: string;
  children?: ReactNode;
}

const LOGO_HEIGHT = 44;
const LOGO_WIDTH = 41;
const ICON_SIZE = 28;
const BOTTOM_GAP = 16;

const AuthMark = ({ icon }: Pick<AuthScaffoldProps, "icon">) =>
  icon === undefined ? (
    <Logo width={LOGO_WIDTH} height={LOGO_HEIGHT} accessibilityElementsHidden />
  ) : (
    <View className="size-16 items-center justify-center rounded-full bg-muted">
      <Icon icon={icon} size={ICON_SIZE} tone="label" />
    </View>
  );

export const AuthScaffold = ({
  subtitle,
  title,
  icon,
  hero,
  footer,
  testID,
  children,
}: AuthScaffoldProps) => {
  const insets = useSafeAreaInsets();

  return (
    <KeyboardAvoidingView
      testID={testID}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      className="flex-1 bg-background"
    >
      <ScrollView
        className="flex-1"
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={{
          flexGrow: 1,
          paddingBottom: Math.max(insets.bottom, BOTTOM_GAP),
          paddingTop: insets.top,
        }}
      >
        <View className="w-full max-w-md flex-1 justify-center gap-8 self-center px-6 py-8">
          <View className="items-center gap-3">
            {hero ?? <AuthMark icon={icon} />}
            <View className="items-center gap-2">
              <Text
                accessibilityRole="header"
                className="text-center font-bold text-xl tracking-tight"
              >
                {title ?? m.pwa_name()}
              </Text>
              {subtitle === undefined ? null : (
                <Text className="text-center text-muted-foreground text-sm">{subtitle}</Text>
              )}
            </View>
          </View>
          {children === undefined ? null : <View className="w-full gap-6">{children}</View>}
        </View>
        {footer === undefined ? null : (
          <View className="w-full max-w-md items-center self-center px-6">{footer}</View>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
};
