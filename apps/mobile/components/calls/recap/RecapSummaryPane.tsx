import type { ReactElement } from "react";
import type { NativeScrollEvent, NativeSyntheticEvent } from "react-native";
import type { RecapCall } from "@/components/calls/recap/useRecapCall";
import type { RecapDebriefView } from "@/components/calls/recap/useRecapDebrief";
import { Text } from "@reintersect/ui-react-native";
import { ScrollView, View } from "react-native";
import { RecapProgress } from "@/components/calls/recap/RecapProgress";
import { RecapSummarySections } from "@/components/calls/recap/RecapSummarySections";

export interface RecapSummaryPaneProps {
  recap: RecapCall;
  header: ReactElement;
  debrief: RecapDebriefView | null;
  retrying: boolean;
  onRetry: () => void;
  onCite: (seq: number) => void;
  onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
}

export const RecapSummaryPane = ({
  recap,
  header,
  debrief,
  retrying,
  onRetry,
  onCite,
  onScroll,
}: RecapSummaryPaneProps) => {
  const { summary, status } = recap;

  return (
    <ScrollView
      testID="recapSummaryPane"
      className="flex-1 bg-background"
      contentInsetAdjustmentBehavior="automatic"
      scrollEventThrottle={16}
      onScroll={onScroll}
      contentContainerClassName="pb-12"
    >
      {header}
      {status === "ready" ? null : (
        <View className="px-4 pt-5">
          <RecapProgress
            deletedLabel={recap.deletedLabel}
            status={status}
            retrying={retrying}
            onRetry={onRetry}
          />
        </View>
      )}
      {summary === null ? null : (
        <>
          <View className="gap-2 px-4 pt-5">
            <Text accessibilityRole="header" className="font-semibold text-title3">
              {summary.headline}
            </Text>
            <Text className="text-body">{summary.overview.text}</Text>
          </View>
          {debrief?.lede ? (
            <View className="mx-4 mt-4 flex-row gap-3">
              <View className="w-[3px] rounded-full bg-border" />
              <Text className="min-w-0 flex-1 text-callout text-muted-foreground">
                {debrief.lede}
              </Text>
            </View>
          ) : null}
          <RecapSummarySections
            summary={summary}
            context={{
              citeTimes: recap.citeTimes,
              annotations: debrief?.annotations ?? new Map(),
              handles: recap.handles,
              onCite,
            }}
          />
        </>
      )}
    </ScrollView>
  );
};
