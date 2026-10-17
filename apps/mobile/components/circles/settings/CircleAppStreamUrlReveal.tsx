import type { CircleAppStreamReveal } from "@/components/circles/settings/CircleAppStreamEditor";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { View } from "react-native";
import { CopyFeedbackIcon } from "@/components/publicLinks/CopyFeedbackIcon";
import { useCopyFeedback } from "@/components/publicLinks/useCopyFeedback";
import { SettingsButton } from "@/components/settings/SettingsButton";
import { useTheme } from "@/hooks/useTheme";

export interface CircleAppStreamUrlRevealProps {
  reveal: CircleAppStreamReveal;
  onCopy: (url: string) => Promise<boolean>;
  onDone: () => void;
}

export const CircleAppStreamUrlReveal = ({
  reveal,
  onCopy,
  onDone,
}: CircleAppStreamUrlRevealProps) => {
  const theme = useTheme();
  const feedback = useCopyFeedback(reveal.url);

  return (
    <View
      testID="circleAppUrlReveal"
      className="mx-4 mt-6 gap-3 rounded-xl border border-border p-4"
      style={{ borderCurve: "continuous" }}
    >
      <View className="gap-1">
        <Text className="font-medium text-[15px] leading-5">
          {reveal.isNew
            ? m.settings_circle_apps_create_ready_title({ name: reveal.name })
            : reveal.name}
        </Text>
        <Text className="text-muted-foreground text-sm">
          {m.settings_circle_apps_create_setup_description()}
        </Text>
      </View>
      <View className="rounded-xl bg-muted p-3" style={{ borderCurve: "continuous" }}>
        <Text selectable testID="circleAppUrl" className="font-[Menlo] text-footnote">
          {reveal.url}
        </Text>
      </View>
      <View className="flex-row gap-2">
        <SettingsButton
          label={m.settings_circle_apps_copy_url()}
          leading={<CopyFeedbackIcon copied={feedback.copied} color={theme.brandForeground} />}
          variant="default"
          className="flex-1"
          onPress={() => feedback.copy(() => onCopy(reveal.url))}
        />
        <SettingsButton label={m.common_actions_done()} className="flex-1" onPress={onDone} />
      </View>
    </View>
  );
};
