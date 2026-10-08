import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { View } from "react-native";
import { InsetGroup } from "@/components/native/InsetGroup";
import { SettingsButton } from "@/components/settings/SettingsButton";

const BULLET_PREFIX = "- ";

export interface CircleMemoryProfileGroupProps {
  summary: string | null | undefined;
  fallback: boolean;
  nounPlural: string;
  showRetry: boolean;
  onRetry: () => void;
}

const SummaryText = ({ summary }: { summary: string }) => {
  const lines = summary
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  return (
    <View className="gap-2.5">
      {lines.map((line) =>
        line.startsWith(BULLET_PREFIX) ? (
          <View key={line} className="flex-row gap-2 pl-1">
            <Text className="text-muted-foreground text-sm leading-6">•</Text>
            <Text className="min-w-0 flex-1 text-sm leading-6">
              {line.slice(BULLET_PREFIX.length).trim()}
            </Text>
          </View>
        ) : (
          <Text key={line} className="text-sm leading-6">
            {line}
          </Text>
        ),
      )}
    </View>
  );
};

export const CircleMemoryProfileGroup = ({
  summary,
  fallback,
  nounPlural,
  showRetry,
  onRetry,
}: CircleMemoryProfileGroupProps) => (
  <>
    <InsetGroup
      header={m.settings_circle_memory_heading({ nounPlural })}
      footer={m.settings_circle_memory_blurb()}
    >
      {summary?.trim() ? (
        <View className="gap-3 px-4 py-4">
          <SummaryText summary={summary} />
          {fallback ? (
            <Text className="text-[13px] text-muted-foreground leading-[18px]">
              {m.settings_agents_memory_fallback_notice({ nounPlural })}
            </Text>
          ) : null}
        </View>
      ) : (
        <View className="items-center gap-1 px-6 py-8">
          <Text className="text-center text-muted-foreground text-sm">
            {m.settings_agents_memory_empty_title()}
          </Text>
          <Text className="text-center text-[13px] text-muted-foreground leading-[18px]">
            {m.settings_agents_memory_empty_description({ nounPlural })}
          </Text>
        </View>
      )}
    </InsetGroup>
    {showRetry ? (
      <View className="mx-4 mt-4 items-start">
        <SettingsButton label={m.common_actions_try_again()} size="sm" onPress={onRetry} />
      </View>
    ) : null}
  </>
);
