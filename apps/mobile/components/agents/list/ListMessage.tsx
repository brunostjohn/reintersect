import { Text } from "@reintersect/ui-react-native";
import { View } from "react-native";
import { SettingsButton } from "@/components/settings/SettingsButton";

export interface ListMessageAction {
  label: string;
  onPress: () => void;
}

export interface ListMessageProps {
  title: string;
  body?: string;
  action?: ListMessageAction;
  tone?: "neutral" | "error";
  testID?: string;
}

export const ListMessage = ({
  title,
  body,
  action,
  tone = "neutral",
  testID,
}: ListMessageProps) => (
  <View
    testID={testID}
    accessibilityRole={tone === "error" ? "alert" : undefined}
    className="items-center gap-1 px-6 py-16"
  >
    <Text
      lineBreakStrategyIOS="push-out"
      className="text-center font-medium text-foreground text-sm leading-5"
    >
      {title}
    </Text>
    {body === undefined ? null : (
      <Text
        lineBreakStrategyIOS="push-out"
        className="max-w-72 text-center text-[13px] text-muted-foreground leading-5"
      >
        {body}
      </Text>
    )}
    {action === undefined ? null : (
      <SettingsButton
        label={action.label}
        variant="outline"
        size="sm"
        onPress={action.onPress}
        className="mt-3"
      />
    )}
  </View>
);
