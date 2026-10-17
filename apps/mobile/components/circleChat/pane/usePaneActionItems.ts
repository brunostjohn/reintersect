import type { NativeMenuItem } from "@/components/native/types";
import type { Post } from "@/components/posts/postContext";
import { m } from "@reintersect/copy/messages";
import { useConversationCallItems } from "@/components/calls/useConversationCallItems";
import { usePostCalls } from "@/components/calls/usePostCalls";
import { useCircleWritable } from "@/components/connect/circleConnectionContext";
import { usePostDecision } from "@/components/posts/PostDecisionProvider";
import { usePostExecute } from "@/components/posts/PostExecuteSheet";
import { isInCircle } from "@/components/posts/postContext";
import { haptics } from "@/lib/haptics";

interface PaneActionItemsOptions {
  readonly post: Post | undefined;
  readonly postId: string;
  readonly teamId: string;
  readonly teamSlug: string;
}

export const usePaneActionItems = ({ post, postId, teamId, teamSlug }: PaneActionItemsOptions) => {
  const decisions = usePostDecision();
  const execute = usePostExecute();
  const writable = useCircleWritable();
  const location = { postId, teamId, teamSlug };
  const callItems = useConversationCallItems({ ...location, source: "floating_header" });
  const calls = usePostCalls(location);

  if (post === undefined || !writable) return [];

  const inCircle = isInCircle(post);
  const decide: NativeMenuItem = {
    label: decisions.decided
      ? m.circles_post_actions_update_decision()
      : m.circles_resolve_action(),
    icon: "gavel",
    disabled: decisions.running,
    onPress: () => {
      haptics.tap();
      decisions.open("decide");
    },
  };
  const run: NativeMenuItem = {
    label: m.circles_execute_action(),
    icon: "bot",
    onPress: () => {
      haptics.tap();
      execute.open({ source: "dropdown" });
    },
  };
  const call: NativeMenuItem = {
    label: calls.joinTarget === undefined ? m.circle_chat_pane_action_call() : m.calls_recap_join(),
    icon: "phone",
    submenu: callItems,
  };

  return [
    ...(inCircle && decisions.available ? [decide] : []),
    ...(inCircle && execute.available ? [run] : []),
    ...(callItems.length > 0 ? [call] : []),
  ];
};
