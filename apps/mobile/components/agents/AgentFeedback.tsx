import type { MutatorResult } from "@reintersect/database/zero";
import type { AlertButton } from "react-native";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { useZero } from "@reintersect/database/zero/react";
import { mutators } from "@reintersect/zero";
import { ThumbsDown, ThumbsUp } from "lucide-react-native";
import { useState } from "react";
import { Alert, Platform } from "react-native";
import { AgentActionButton } from "@/components/agents/AgentMessageActions";
import { awaitAgentMutation } from "@/lib/agents/mutation";
import { showToast } from "@/lib/toast";

interface FeedbackRow {
  id: string;
  rating: "Up" | "Down";
  reason: string | null;
}

interface AgentFeedbackProps {
  conversationId: string;
  assistantMessageId: string;
  feedback?: FeedbackRow;
}

export const AgentFeedback = ({
  conversationId,
  assistantMessageId,
  feedback,
}: AgentFeedbackProps) => {
  const zero = useZero();
  const [pending, setPending] = useState(false);
  const liked = feedback?.rating === "Up";
  const disliked = feedback?.rating === "Down";

  const run = async (mutation: MutatorResult) => {
    setPending(true);
    try {
      await awaitAgentMutation(mutation);
    } catch {
      showToast({ title: m.mobile_agent_feedback_failed(), kind: "error" });
    } finally {
      setPending(false);
    }
  };

  const rate = (rating: "Up" | "Down", reason: string | null) =>
    void run(
      zero.mutate(
        mutators.ai.setMessageFeedback({
          id: feedback?.id ?? createId(),
          conversationId,
          assistantMessageId,
          rating,
          reason,
        }),
      ),
    );

  const clear = () => {
    if (feedback) void run(zero.mutate(mutators.ai.clearMessageFeedback({ id: feedback.id })));
  };

  const dislike = () => {
    if (Platform.OS !== "ios") {
      if (disliked) clear();
      else rate("Down", null);
      return;
    }
    const buttons: AlertButton[] = [
      {
        text: m.common_actions_cancel(),
        style: "cancel",
        onPress: () => {
          if (!disliked) rate("Down", null);
        },
      },
      ...(disliked
        ? [
            {
              text: m.agents_activity_feedback_remove_dislike(),
              style: "destructive" as const,
              onPress: clear,
            },
          ]
        : []),
      {
        text: m.common_actions_send(),
        isPreferred: true,
        onPress: (value?: string) => rate("Down", value?.trim() || null),
      },
    ];
    Alert.prompt(
      m.agents_activity_feedback_reason_title(),
      m.agents_activity_feedback_reason_description(),
      buttons,
      "plain-text",
      feedback?.reason ?? "",
    );
  };

  return (
    <>
      <AgentActionButton
        icon={ThumbsUp}
        label={liked ? m.agents_activity_feedback_remove_like() : m.agents_activity_feedback_like()}
        selected={liked}
        disabled={pending}
        onPress={() => (liked ? clear() : rate("Up", null))}
      />
      <AgentActionButton
        icon={ThumbsDown}
        label={
          disliked
            ? m.agents_activity_feedback_remove_dislike()
            : m.agents_activity_feedback_dislike()
        }
        selected={disliked}
        disabled={pending}
        onPress={dislike}
      />
    </>
  );
};
