import type { JSONContent } from "@tiptap/core";
import type { CallMirrorRecord } from "@/components/calls/callMirror";
import type { RecapDebriefNote } from "@/components/calls/recap/useRecapDebrief";
import type { CallSummaryOpenSource } from "@/components/calls/types";
import { m } from "@reintersect/copy/messages";
import { plainTextFromContent } from "@reintersect/tiptap/isomorphic";
import { Text } from "@reintersect/ui-react-native";
import { Stack } from "expo-router";
import { useEffect, useRef } from "react";
import { ScrollView, View } from "react-native";
import { callDisplayTitle } from "@/components/calls/callFormat";
import { mirrorRecap } from "@/components/calls/recap/mirrorRecap";
import { RecapHeader } from "@/components/calls/recap/RecapHeader";
import { RecapProgress } from "@/components/calls/recap/RecapProgress";
import { RecapSummarySections } from "@/components/calls/recap/RecapSummarySections";
import { HeaderEdgeDepth } from "@/components/native/HeaderEdgeDepth";
import { useHeaderEdgeScroll } from "@/components/native/useHeaderEdgeScroll";
import { useScrollRevealHeader } from "@/components/native/useScrollRevealHeader";
import { useNavTitleFit } from "@/hooks/useNavTitleFit";
import { captureMobileEvent } from "@/lib/analytics";

const SUMMARY_PANE = ["summary"] as const;

const NO_CITE_TIMES: ReadonlyMap<number, number> = new Map();

const NO_ANNOTATIONS: ReadonlyMap<string, readonly RecapDebriefNote[]> = new Map();

export interface ConnectedRecapScreenProps {
  mirror: CallMirrorRecord;
  source: CallSummaryOpenSource | undefined;
}

export const ConnectedRecapScreen = ({ mirror, source }: ConnectedRecapScreenProps) => {
  const edge = useHeaderEdgeScroll();
  const opened = useRef(false);
  const recap = mirrorRecap(mirror);
  const { summary, status } = recap;
  const conversationTitle =
    plainTextFromContent(mirror.post?.title as JSONContent | undefined).trim() ||
    m.common_labels_untitled_conversation();
  const title = callDisplayTitle(mirror.title, conversationTitle);
  const navTitle = useNavTitleFit(title);
  const reveal = useScrollRevealHeader({ title: navTitle.title, offset: edge.offset });
  const circle = mirror.team ? `${mirror.team.emoji ?? ""} ${mirror.team.name}`.trim() : "";

  useEffect(() => {
    if (opened.current || source === undefined) return;
    opened.current = true;
    captureMobileEvent("call_summary_opened", {
      call_id: mirror.originCallId,
      target_call_mirror_id: mirror.id,
      post_id: mirror.postId,
      target_circle_id: mirror.teamId,
      source,
    });
  }, [mirror.id, mirror.originCallId, mirror.postId, mirror.teamId, source]);

  return (
    <>
      <Stack.Screen options={reveal.headerOptions} />
      <ScrollView
        ref={edge.ref}
        testID="connectedRecap"
        className="flex-1 bg-background"
        contentInsetAdjustmentBehavior="automatic"
        scrollEventThrottle={16}
        contentContainerClassName="pb-12"
      >
        <RecapHeader
          facts={recap.facts}
          title={title}
          status={status}
          circle={circle}
          panes={SUMMARY_PANE}
          pane="summary"
          onPaneChange={() => undefined}
          onHeadingLayout={reveal.onHeadingLayout}
        />
        {status === "ready" ? null : (
          <View className="px-4 pt-5">
            <RecapProgress
              deletedLabel={m.calls_recap_card_recap_deleted()}
              status={status}
              retrying={false}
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
            <RecapSummarySections
              summary={summary}
              context={{
                citeTimes: NO_CITE_TIMES,
                annotations: NO_ANNOTATIONS,
                handles: recap.handles,
                probable: recap.probable,
              }}
            />
          </>
        )}
        <Text
          lineBreakStrategyIOS="push-out"
          className="mx-4 mt-8 text-[13px] text-muted-foreground leading-5"
        >
          {m.connect_calls_recap_hosted({ workspace: mirror.originWorkspaceName })}
        </Text>
      </ScrollView>
      <HeaderEdgeDepth depth={edge.depth} />
      {navTitle.probe}
    </>
  );
};
