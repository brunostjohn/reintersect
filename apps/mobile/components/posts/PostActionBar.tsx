import type { LucideIcon } from "lucide-react-native";
import type { PostDecisionValue } from "@/components/posts/PostDecisionProvider";
import { m } from "@reintersect/copy/messages";
import { Bot, Gavel, Phone, SmilePlus } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { formatScheduledPhrase } from "@/components/calls/callFormat";
import { useConversationCallItems } from "@/components/calls/useConversationCallItems";
import { usePostCalls } from "@/components/calls/usePostCalls";
import { useCircleWritable } from "@/components/connect/circleConnectionContext";
import { useEmojiPicker } from "@/components/emoji/EmojiPickerProvider";
import { NativeDropdown } from "@/components/menus/NativeDropdown";
import { Icon } from "@/components/native/Icon";
import { usePostDecision } from "@/components/posts/PostDecisionProvider";
import { usePostExecute, usePostExecuteAgentName } from "@/components/posts/PostExecuteSheet";
import { PostReactions, usePostReactionMutations } from "@/components/posts/PostReactions";
import { isInCircle, usePost } from "@/components/posts/postContext";
import { useAgentNoun } from "@/hooks/useAgentNoun";
import { haptics } from "@/lib/haptics";

const GLYPH_SIZE = 20;
const ACTION_HIT_SLOP = 2;

interface ActionButtonProps {
  testID: string;
  label: string;
  icon: LucideIcon;
  active?: boolean;
  disabled?: boolean;
  onPress: () => void;
}

const ActionButton = ({
  testID,
  label,
  icon,
  active = false,
  disabled = false,
  onPress,
}: ActionButtonProps) => (
  <Pressable
    testID={testID}
    accessibilityRole="button"
    accessibilityLabel={label}
    accessibilityState={{ disabled, busy: disabled && active }}
    disabled={disabled}
    onPress={() => {
      haptics.tap();
      onPress();
    }}
    hitSlop={ACTION_HIT_SLOP}
    className="size-10 items-center justify-center rounded-full active:bg-muted"
  >
    <Icon icon={icon} size={GLYPH_SIZE} tone={active ? "label" : "secondary"} />
  </Pressable>
);

const decideLabel = (decisions: PostDecisionValue) => {
  if (decisions.running) return m.circles_decision_working();
  if (decisions.decided) return m.circles_post_actions_update_decision();
  return m.circles_post_actions_resolve_this();
};

interface CallActionProps {
  postId: string;
  teamId: string;
  teamSlug: string;
}

const CallAction = (location: CallActionProps) => {
  const items = useConversationCallItems({ ...location, source: "actions_bar" });
  const calls = usePostCalls(location);
  const [primary] = items;
  if (primary === undefined) return null;

  const upcoming = calls.joinTarget === undefined ? calls.nextScheduled?.scheduledFor : undefined;

  return (
    <NativeDropdown
      items={items}
      label={upcoming ? formatScheduledPhrase(upcoming, calls.nowMs) : undefined}
    >
      <View
        testID="postActionCall"
        accessibilityRole="button"
        accessibilityLabel={primary.label}
        hitSlop={ACTION_HIT_SLOP}
        className="size-10 items-center justify-center rounded-full"
      >
        <View>
          <Icon icon={Phone} size={GLYPH_SIZE} tone="secondary" />
          {calls.live ? (
            <View
              testID="postActionCallLive"
              className="absolute -top-0.5 -right-0.5 size-1.5 rounded-full bg-brand-600 dark:bg-brand-300"
            />
          ) : null}
        </View>
      </View>
    </NativeDropdown>
  );
};

export const PostActionBar = () => {
  const { post } = usePost();
  const decisions = usePostDecision();
  const execute = usePostExecute();
  const agentName = usePostExecuteAgentName();
  const agentNoun = useAgentNoun();
  const { pickEmoji } = useEmojiPicker();
  const reactions = usePostReactionMutations({ postId: post.id, teamId: post.teamId });
  const inCircle = isInCircle(post);
  const writable = useCircleWritable();

  return (
    <View testID="postActionBar" className="flex-row flex-wrap items-center px-4">
      <PostReactions
        postId={post.id}
        teamId={post.teamId}
        reactions={post.reactions}
        withAddButton={false}
        className="mr-1 max-w-full"
      />
      <View accessibilityRole="toolbar" className="mr-1 flex-row items-center">
        {writable ? (
          <ActionButton
            testID="postActionReact"
            icon={SmilePlus}
            label={m.common_actions_add_reaction()}
            onPress={() =>
              pickEmoji((emoji) => reactions.add({ emoji, source: "reaction_picker" }), {
                customEmoji: "reaction",
                teamId: post.teamId,
              })
            }
          />
        ) : null}
        {inCircle && decisions.available ? (
          <ActionButton
            testID="postActionDecide"
            icon={Gavel}
            label={decideLabel(decisions)}
            active={decisions.running}
            disabled={decisions.running}
            onPress={() => decisions.open("decide")}
          />
        ) : null}
        {inCircle && execute.available ? (
          <ActionButton
            testID="postActionExecute"
            icon={Bot}
            label={
              agentName
                ? m.circles_execute_with_agent({ agent: agentName })
                : m.circles_execute_with_noun({ noun: agentNoun.lower })
            }
            onPress={() => execute.open({ source: "actions_bar" })}
          />
        ) : null}
        {post.team?.slug ? (
          <CallAction postId={post.id} teamId={post.teamId} teamSlug={post.team.slug} />
        ) : null}
      </View>
    </View>
  );
};
