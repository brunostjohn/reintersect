import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";
import { cn } from "@reintersect/ui-react-native";
import { ReactionList } from "@/components/reactions/ReactionList";
import { memberReactionActor } from "@/components/reactions/reactionActors";
import { useAgentMessageReaction } from "@/hooks/agents/useAgentMessageReaction";
import { useMyMemberId } from "@/lib/member";

type AgentReaction = NonNullable<
  NonNullable<
    QueryResultType<typeof queries.ai.conversationEvents>[number]["assistantMessage"]
  >["reactions"]
>[number];

interface AgentMessageReactionsProps {
  conversationId: string;
  messageId: string;
  reactions: readonly AgentReaction[];
  enabled: boolean;
  align?: "start" | "end";
  className?: string;
}

export const AgentMessageReactions = ({
  conversationId,
  messageId,
  reactions,
  enabled,
  align = "start",
  className,
}: AgentMessageReactionsProps) => {
  const myMemberId = useMyMemberId();
  const reaction = useAgentMessageReaction({ conversationId, messageId });

  if (reactions.length === 0) return null;

  const toggle = (emoji: string, reacted: boolean) => {
    if (reacted) {
      reaction.remove(emoji);
      return;
    }
    if (enabled) reaction.add(emoji, "reaction_chip");
  };

  return (
    <ReactionList
      reactions={reactions}
      actorOf={(item) => ({ ...memberReactionActor(item), emoji: item.emoji })}
      myMemberId={myMemberId}
      onToggle={toggle}
      onAdd={enabled ? reaction.pick : undefined}
      align={align}
      className={cn("mt-1", align === "end" && "max-w-[60%]", className)}
    />
  );
};
