import type { ReactionActor, ReactionGroup } from "@/components/reactions/reactionActors";
import { LegendList } from "@legendapp/list/react-native";
import { m } from "@reintersect/copy/messages";
import { BODY_EMOJI_LINE_HEIGHT, Text } from "@reintersect/ui-react-native";
import { Array, Option } from "effect";
import { useWindowDimensions, View } from "react-native";
import { AvatarWrapper } from "@/components/AvatarWrapper";
import { ExternalPersonAvatar } from "@/components/connect/ExternalPersonAvatar";
import { useFitListHeight } from "@/components/lists/useFitListHeight";
import { FIT_MAX_SHARE, GlassSheet } from "@/components/native/GlassSheet";
import { ListRow } from "@/components/native/ListRow";
import { ReintersectMarkAvatar } from "@/components/ReintersectMarkAvatar";
import {
  REACTION_GROUP_RAIL_HEIGHT,
  ReactionGroupRail,
} from "@/components/reactions/ReactionGroupRail";
import { useReactionLabel } from "@/components/reactions/useReactionLabel";
import { memberDisplayName } from "@/lib/people";

export interface ReactionActorsSheetProps {
  open: boolean;
  groups: ReadonlyArray<ReactionGroup>;
  emoji: string | null;
  onSelect: (emoji: string) => void;
  onClose: () => void;
}

const textReactionNote = ({ anchorKeys, hasWholeReaction }: ReactionActor) =>
  hasWholeReaction || anchorKeys.length === 0
    ? undefined
    : m.composer_reaction_note_highlighted_text();

const actorSubtitle = (actor: ReactionActor) =>
  [actor.external?.subtitle, textReactionNote(actor)].filter(Boolean).join(" · ") || undefined;

const PLAIN_ROW_HEIGHT = 44;
const SUBTITLED_ROW_HEIGHT = 58;
const HEADER_RESERVE = 96;

const actorRowType = (actor: ReactionActor) =>
  actorSubtitle(actor) === undefined ? "plain" : "subtitled";

const actorRowEstimate = (actor: ReactionActor) =>
  actorRowType(actor) === "plain" ? PLAIN_ROW_HEIGHT : SUBTITLED_ROW_HEIGHT;

const estimatedListHeight = (actors: ReadonlyArray<ReactionActor>) =>
  actors.reduce((total, actor) => total + actorRowEstimate(actor), 0);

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

interface ActorListProps {
  group: ReactionGroup;
  reserved: number;
  floor: number;
}

const ActorList = ({ group, reserved, floor }: ActorListProps) => {
  const list = useFitListHeight({ estimate: estimatedListHeight(group.actors), reserved });

  return (
    <View>
      <ReactedWithHeader reactionKey={group.emoji} />
      <View style={{ height: Math.max(list.height, floor) }}>
        <LegendList
          data={group.actors}
          keyExtractor={(actor) => actor.id}
          getItemType={actorRowType}
          estimatedItemSize={PLAIN_ROW_HEIGHT}
          getEstimatedItemSize={actorRowEstimate}
          recycleItems
          onContentSizeChange={list.onContentSizeChange}
          renderItem={({ item }) => (
            <ListRow
              title={memberDisplayName(item)}
              subtitle={actorSubtitle(item)}
              titleLines={1}
              subtitleLines={1}
              leading={<ActorAvatar actor={item} />}
            />
          )}
        />
      </View>
    </View>
  );
};

interface ReactionActorsProps {
  groups: ReadonlyArray<ReactionGroup>;
  group: ReactionGroup;
  onSelect: (emoji: string) => void;
}

const ReactionActors = ({ groups, group, onSelect }: ReactionActorsProps) => {
  const { height } = useWindowDimensions();
  const railed = groups.length > 1;
  const reserved = railed ? HEADER_RESERVE + REACTION_GROUP_RAIL_HEIGHT : HEADER_RESERVE;
  const tallest = Array.reduce(groups, 0, (max, { actors }) =>
    Math.max(max, estimatedListHeight(actors)),
  );
  const floor = railed ? Math.min(tallest, height * FIT_MAX_SHARE - reserved) : 0;

  return (
    <View>
      {railed ? (
        <ReactionGroupRail groups={groups} selected={group.emoji} onSelect={onSelect} />
      ) : null}
      <ActorList key={group.emoji} group={group} reserved={reserved} floor={floor} />
    </View>
  );
};

export const ReactionActorsSheet = ({
  open,
  groups,
  emoji,
  onSelect,
  onClose,
}: ReactionActorsSheetProps) => {
  const group = Option.orElse(
    Array.findFirst(groups, (candidate) => candidate.emoji === emoji),
    () => Array.head(groups),
  );

  return (
    <GlassSheet open={open && Option.isSome(group)} onClose={onClose} testID="reactionActorsSheet">
      {Option.match(group, {
        onNone: () => null,
        onSome: (selected) => (
          <ReactionActors groups={groups} group={selected} onSelect={onSelect} />
        ),
      })}
    </GlassSheet>
  );
};
