import { View } from "react-native";
import { DecisionPanel } from "@/components/posts/DecisionPanel";
import { usePostDecision } from "@/components/posts/PostDecisionProvider";
import { isInCircle, usePost } from "@/components/posts/postContext";

export const PaneDecisionRun = () => {
  const { post } = usePost();
  const decisions = usePostDecision();

  if (!isInCircle(post) || decisions.decided || post.latestDecisionRun === undefined) return null;

  return (
    <View className="-mx-4">
      <DecisionPanel />
    </View>
  );
};
