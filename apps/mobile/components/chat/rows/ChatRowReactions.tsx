/** @jsxImportSource react */
import type { ReactionActor, ReactionGroup } from "@/components/reactions/reactionActors";
import { StyleSheet } from "react-native";
import { ReactionList } from "@/components/reactions/ReactionList";
import { useMyMemberId } from "@/lib/member";

const styles = StyleSheet.create({ list: { marginTop: 4, minHeight: 28 } });

interface ChatReaction {
  readonly emoji: string;
  readonly actor: ReactionActor;
}

export const flattenReactionGroups = (groups: ReadonlyArray<ReactionGroup>) =>
  groups.flatMap(({ emoji, actors }) => actors.map((actor): ChatReaction => ({ emoji, actor })));

const actorOf = ({ actor }: ChatReaction) => actor;

export interface ChatRowReactionsProps {
  groups: ReadonlyArray<ReactionGroup>;
  onToggle: (emoji: string, reacted: boolean) => void;
  onAdd: () => void;
  actorsKey?: string;
}

export const ChatRowReactions = ({ groups, onToggle, onAdd, actorsKey }: ChatRowReactionsProps) => {
  const myMemberId = useMyMemberId();

  if (groups.length === 0) return null;

  return (
    <ReactionList
      reactions={flattenReactionGroups(groups)}
      actorOf={actorOf}
      myMemberId={myMemberId}
      onToggle={onToggle}
      onAdd={onAdd}
      size="compact"
      style={styles.list}
      actorsKey={actorsKey}
      rasterIcon
    />
  );
};
