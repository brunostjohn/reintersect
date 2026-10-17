import type { LucideIcon } from "lucide-react-native";
import type {
  ProactiveFeedback as Feedback,
  ProactiveMessage,
} from "@/components/chat/model/types";
import { m } from "@reintersect/copy/messages";
import { useZero } from "@reintersect/database/zero/react";
import { mutators } from "@reintersect/zero";
import { Array } from "effect";
import { ThumbsDown, ThumbsUp, X } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { Icon, useIconColor } from "@/components/native/Icon";
import { haptics } from "@/lib/haptics";
import { observeMutation } from "@/lib/optimisticMutation";
import { showToast } from "@/lib/toast";

const GLYPH_SIZE = 14;

interface FeedbackAction {
  readonly key: string;
  readonly icon: LucideIcon;
  readonly label: string;
  readonly feedback: Feedback | undefined;
  readonly dismiss: boolean;
}

export interface ProactiveFeedbackProps {
  teamId: string;
  proactive: ProactiveMessage;
}

const feedbackActions = (): ReadonlyArray<FeedbackAction> => [
  {
    key: "helpful",
    icon: ThumbsUp,
    label: m.circle_chat_machine_proactive_useful(),
    feedback: "helpful",
    dismiss: false,
  },
  {
    key: "unhelpful",
    icon: ThumbsDown,
    label: m.circle_chat_machine_proactive_not_useful(),
    feedback: "unhelpful",
    dismiss: true,
  },
  {
    key: "dismiss",
    icon: X,
    label: m.common_actions_dismiss(),
    feedback: undefined,
    dismiss: true,
  },
];

export const ProactiveFeedback = ({ teamId, proactive }: ProactiveFeedbackProps) => {
  const zero = useZero();
  const muted = useIconColor("secondary");

  if (proactive.dismissed) return null;

  const useful = proactive.feedback === "helpful";
  const actions = useful
    ? Array.filter(feedbackActions(), ({ feedback }) => feedback === undefined)
    : feedbackActions();

  const send = ({ feedback, dismiss }: FeedbackAction) => {
    haptics.select();
    const outcome = observeMutation(() =>
      zero.mutate(
        mutators.circleChat.dismissProactive({
          teamId,
          proactiveId: proactive.id,
          feedback,
          dismiss,
        }),
      ),
    );

    void outcome.confirmed.then((confirmed) => {
      if (!confirmed) {
        showToast({ kind: "error", title: m.circle_chat_machine_proactive_feedback_failed() });
      }
    });
  };

  return (
    <View
      accessibilityLabel={m.circle_chat_machine_proactive_feedback_label()}
      className="-mt-0.5 -mr-1 shrink-0 flex-row items-center gap-0.5"
      testID="proactiveFeedback"
    >
      {useful ? (
        <View
          accessibilityLabel={m.circle_chat_machine_proactive_marked_useful()}
          className="size-6 items-center justify-center"
        >
          <ThumbsUp size={GLYPH_SIZE} color={muted} fill={muted} />
        </View>
      ) : null}
      {actions.map((action) => (
        <Pressable
          key={action.key}
          accessibilityRole="button"
          accessibilityLabel={action.label}
          hitSlop={6}
          onPress={() => send(action)}
          className="size-6 items-center justify-center rounded-full active:bg-muted"
          testID={`proactiveFeedback-${action.key}`}
        >
          <Icon icon={action.icon} size={GLYPH_SIZE} />
        </Pressable>
      ))}
    </View>
  );
};
