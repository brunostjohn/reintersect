import type { Circle } from "@/components/circles/circleContext";
import { NotificationKeys } from "@reintersect/effect/schema";
import { useLocalSearchParams, useRouter } from "expo-router";
import { memo, useEffect, useState } from "react";
import { View } from "react-native";
import Animated, { useReducedMotion } from "react-native-reanimated";
import { useActivityItemChrome } from "@/components/activity";
import { CircleConnectionProvider } from "@/components/connect/CircleConnectionProvider";
import { PRESENCE_SLOW_MS, presenceFadeIn } from "@/components/native/presenceMotion";
import { PostDecisionProvider } from "@/components/posts/PostDecisionProvider";
import { PostExecuteProvider } from "@/components/posts/PostExecuteSheet";
import { PostProvider, useThreadTargetState } from "@/components/posts/postContext";
import { useHideTabBar } from "@/components/tabBar/TabBarProvider";
import { useNotificationRead } from "@/hooks/useNotificationRead";
import { usePostPresence } from "@/hooks/useRealtimeActivity";
import { captureMobileEvent } from "@/lib/analytics";
import { useSetViewingCircle } from "@/lib/presence/viewingCircle";
import { useSetViewingPost } from "@/lib/presence/viewingPost";
import { ConversationPaneBody } from "./ConversationPaneBody";
import { PaneToolbar } from "./PaneToolbar";
import { PaneUnavailable } from "./PaneUnavailable";
import { usePaneConversation } from "./usePaneConversation";

export interface ConversationPaneScreenProps {
  postId: string;
  teamId: string;
  teamSlug: string;
  circleEmoji: Circle["emoji"];
  circleName: Circle["name"];
  late?: boolean;
}

const FILL = { flex: 1 };

interface PaneScreenMarksProps {
  readonly postId: string;
  readonly ready: boolean;
}

const PaneScreenMarks = ({ postId, ready }: PaneScreenMarksProps) => {
  usePostPresence(postId);
  useNotificationRead(ready ? NotificationKeys.post(postId) : undefined);

  return null;
};

type PaneSeedChromeProps = Pick<
  ConversationPaneScreenProps,
  "teamSlug" | "circleEmoji" | "circleName"
>;

const PaneSeedChrome = ({ teamSlug, circleEmoji, circleName }: PaneSeedChromeProps) => {
  const chrome = useActivityItemChrome();

  return (
    <PaneToolbar
      card={undefined}
      teamSlug={teamSlug}
      circleEmoji={circleEmoji}
      circleName={circleName}
      leading={chrome.toolbarItems}
    />
  );
};

const ConversationPaneScreenView = ({ late = false, ...props }: ConversationPaneScreenProps) => {
  const { postId, teamId, teamSlug, circleEmoji, circleName } = props;
  const router = useRouter();
  const reduceMotion = useReducedMotion();
  const { from, activity } = useLocalSearchParams<{ from?: string; activity?: string }>();
  const conversation = usePaneConversation({ teamId, teamSlug, postId });
  const thread = useThreadTargetState();
  const { loadState, detail } = conversation;
  const mergedInto = loadState.kind === "merged" ? loadState.postId : undefined;
  const announced = from !== undefined || activity !== undefined;
  const marks = <PaneScreenMarks postId={postId} ready={loadState.kind === "ready"} />;
  const [blankAtMount] = useState(detail === undefined);
  const arrival = late || blankAtMount ? presenceFadeIn(reduceMotion, PRESENCE_SLOW_MS) : undefined;

  useHideTabBar();
  useSetViewingCircle({ teamId, view: "chat" });
  useSetViewingPost(postId);

  useEffect(() => {
    if (announced) return;

    captureMobileEvent("circle_chat_conversation_opened", {
      target_circle_id: teamId,
      from: "pane_link",
    });
  }, [announced, teamId]);

  useEffect(() => {
    if (mergedInto === undefined) return;

    router.replace({ pathname: "/conversation/[id]", params: { id: mergedInto } });
  }, [mergedInto, router]);

  if (loadState.kind === "missing" || loadState.kind === "error") {
    return (
      <>
        {marks}
        <PaneUnavailable kind={loadState.kind} onRetry={conversation.retry} />
      </>
    );
  }

  if (detail === undefined) {
    return (
      <>
        {marks}
        <PaneSeedChrome teamSlug={teamSlug} circleEmoji={circleEmoji} circleName={circleName} />
        <View className="flex-1 bg-background" />
      </>
    );
  }

  return (
    <>
      {marks}
      <PostProvider
        post={conversation.post}
        threadBlocks={conversation.threadBlocks}
        thread={thread}
      >
        <PostExecuteProvider>
          <PostDecisionProvider>
            <CircleConnectionProvider teamId={teamId}>
              <Animated.View style={FILL} entering={arrival}>
                <ConversationPaneBody {...props} conversation={conversation} detail={detail} />
              </Animated.View>
            </CircleConnectionProvider>
          </PostDecisionProvider>
        </PostExecuteProvider>
      </PostProvider>
    </>
  );
};

export const ConversationPaneScreen = memo(ConversationPaneScreenView);
