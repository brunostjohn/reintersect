import type { ConversationSeed } from "@/lib/routeSeeds";
import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { ConversationPaneScreen } from "@/components/circleChat/pane/ConversationPaneScreen";
import { useConversationPaneIntent } from "@/components/circleChat/useCircleChatIntent";
import { useCircleChatSurface } from "@/components/circleChat/useCircleChatSurface";
import { LegacyConversationScreen } from "@/components/posts/LegacyConversationScreen";
import { conversationSeeds } from "@/lib/routeSeeds";

interface ConversationRouteProps {
  postId: string;
}

const ConversationRoute = ({ postId }: ConversationRouteProps) => {
  const [seed] = useState(() => conversationSeeds.get(postId));
  const [reference, details] = useQuery(queries.posts.reference({ postId }));
  const post = reference?.id === postId ? reference : undefined;
  const live: ConversationSeed | undefined =
    post?.team === undefined
      ? undefined
      : {
          teamId: post.teamId,
          slug: post.team.slug,
          circleName: post.team.name,
          circleEmoji: post.team.emoji,
        };
  const circle = live ?? seed;
  const { state } = useCircleChatSurface({ teamId: circle?.teamId });
  const paneIntent = useConversationPaneIntent();
  const unresolved =
    seed === undefined &&
    post === undefined &&
    (details.type === "complete" || details.type === "error");
  const paneState = state === "chat" || (state === "pending" && seed?.chat === true);
  const [blankAtOpen] = useState(circle === undefined || !paneState);
  const teamId = circle?.teamId;
  const legacy = state === "legacy";
  const arrived = live !== undefined;

  useEffect(() => {
    if (teamId === undefined || legacy) return;

    paneIntent({ teamId, postId });
  }, [legacy, paneIntent, postId, teamId]);

  useEffect(() => {
    if (arrived) conversationSeeds.forget(postId);
  }, [arrived, postId]);

  if (legacy || unresolved) return <LegacyConversationScreen />;
  if (circle === undefined || !paneState) {
    return (
      <View className="flex-1 bg-background">
        <Stack.Screen options={{ title: "" }} />
      </View>
    );
  }

  return (
    <ConversationPaneScreen
      postId={postId}
      teamId={circle.teamId}
      teamSlug={circle.slug}
      circleEmoji={circle.circleEmoji}
      circleName={circle.circleName}
      late={blankAtOpen}
    />
  );
};

export default function ConversationScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();

  return <ConversationRoute key={id} postId={id} />;
}
