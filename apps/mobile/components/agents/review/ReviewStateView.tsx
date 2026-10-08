import { Button, cn, Text } from "@reintersect/ui-react-native";
import { ActivityIndicator, View } from "react-native";

export interface ReviewStateAction {
  readonly label: string;
  readonly onPress: () => void;
}

interface ReviewStateViewProps {
  readonly title: string;
  readonly body?: string;
  readonly working?: boolean;
  readonly action?: ReviewStateAction;
  readonly pending?: boolean;
  readonly testID?: string;
}

export const ReviewStateView = ({
  title,
  body,
  working = false,
  action,
  pending = false,
  testID,
}: ReviewStateViewProps) => (
  <View testID={testID} className="flex-1 items-center justify-center gap-2 px-6 pb-16">
    {working ? <ActivityIndicator className="mb-1" /> : null}
    <Text
      accessibilityRole="text"
      accessibilityLiveRegion="polite"
      lineBreakStrategyIOS="push-out"
      className={cn(
        "text-center font-medium text-[15px] leading-5",
        working ? "text-muted-foreground" : "text-foreground",
      )}
    >
      {title}
    </Text>
    {body === undefined ? null : (
      <Text
        lineBreakStrategyIOS="push-out"
        className="max-w-xs text-center text-[15px] text-muted-foreground leading-5"
      >
        {body}
      </Text>
    )}
    {action === undefined ? null : (
      <Button
        variant="brand"
        size="sm"
        className="mt-3"
        disabled={pending}
        accessibilityState={{ disabled: pending, busy: pending }}
        onPress={action.onPress}
      >
        {pending ? <ActivityIndicator size="small" color="white" /> : null}
        <Text>{action.label}</Text>
      </Button>
    )}
  </View>
);
