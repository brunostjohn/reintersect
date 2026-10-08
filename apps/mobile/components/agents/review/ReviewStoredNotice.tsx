import { m } from "@reintersect/copy/messages";
import { Button, Text } from "@reintersect/ui-react-native";
import { ActivityIndicator, View } from "react-native";

interface ReviewStoredNoticeProps {
  readonly since: string;
  readonly canWake: boolean;
  readonly waking: boolean;
  readonly onWake: () => void;
}

export const ReviewStoredNotice = ({ since, canWake, waking, onWake }: ReviewStoredNoticeProps) => (
  <View
    testID="reviewStoredNotice"
    className="flex-row items-center gap-3 border-border/70 border-b bg-foreground/[0.04] px-4 py-2.5"
  >
    <Text
      lineBreakStrategyIOS="push-out"
      className="min-w-0 flex-1 text-caption1 text-muted-foreground leading-4"
    >
      {m.mobile_review_stored_notice({ since })}
    </Text>
    {canWake ? (
      <Button
        variant="outline"
        size="sm"
        disabled={waking}
        accessibilityState={{ disabled: waking, busy: waking }}
        onPress={onWake}
      >
        {waking ? <ActivityIndicator size="small" /> : null}
        <Text className="text-footnote">{m.agents_review_sandbox_wake()}</Text>
      </Button>
    ) : null}
  </View>
);
