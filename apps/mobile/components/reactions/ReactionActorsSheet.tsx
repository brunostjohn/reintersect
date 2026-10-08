import type { ReactionActor, ReactionGroup } from "@/components/reactions/reactionActors";
import { m } from "@reintersect/copy/messages";
import { BODY_EMOJI_LINE_HEIGHT, Text } from "@reintersect/ui-react-native";
import { ScrollView } from "react-native";
import { AvatarWrapper } from "@/components/AvatarWrapper";
import { ExternalPersonAvatar } from "@/components/connect/ExternalPersonAvatar";
import { GlassSheet } from "@/components/native/GlassSheet";
import { ListRow } from "@/components/native/ListRow";
import { ReintersectMarkAvatar } from "@/components/ReintersectMarkAvatar";
import { useReactionLabel } from "@/components/reactions/useReactionLabel";
import { memberDisplayName } from "@/lib/people";

export interface ReactionActorsSheetProps {
  open: boolean;
  group: ReactionGroup | null;
  onClose: () => void;
}

const textReactionNote = ({ anchorKeys, hasWholeReaction }: ReactionActor) =>
  hasWholeReaction || anchorKeys.length === 0
    ? undefined
    : m.composer_reaction_note_highlighted_text();

const actorSubtitle = (actor: ReactionActor) =>
  [actor.external?.subtitle, textReactionNote(actor)].filter(Boolean).join(" · ") || undefined;

const ActorAvatar = ({ actor }: { actor: ReactionActor }) => {
  if (actor.external) {
    return (
      <ExternalPersonAvatar
        id={actor.external.id}
        name={actor.external.name}
        imageUrl={actor.external.avatarUrl}
        size={28}
      />
    );
  }

  if (actor.actorId !== undefined) return <ReintersectMarkAvatar size={28} />;

  return <AvatarWrapper memberId={actor.memberId} className="size-7" />;
};

const ReactedWithHeader = ({ reactionKey }: { reactionKey: string }) => {
  const emoji = useReactionLabel(reactionKey);

  return (
    <Text
      accessibilityRole="header"
      className="px-4 pb-1 font-semibold text-headline"
      style={{ lineHeight: BODY_EMOJI_LINE_HEIGHT }}
    >
      {m.mobile_reactions_reactionactorssheet_reacted_with({ emoji })}
    </Text>
  );
};

export const ReactionActorsSheet = ({ open, group, onClose }: ReactionActorsSheetProps) => (
  <GlassSheet open={open} onClose={onClose} testID="reactionActorsSheet">
    {group ? (
      <ScrollView>
        <ReactedWithHeader reactionKey={group.emoji} />
        {group.actors.map((actor) => (
          <ListRow
            key={actor.id}
            title={memberDisplayName(actor)}
            subtitle={actorSubtitle(actor)}
            leading={<ActorAvatar actor={actor} />}
          />
        ))}
      </ScrollView>
    ) : null}
  </GlassSheet>
);
