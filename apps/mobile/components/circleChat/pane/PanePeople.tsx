import type { PanePerson } from "./paneRows";
import { LegendList } from "@legendapp/list/react-native";
import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { useState } from "react";
import { Pressable, useWindowDimensions, View } from "react-native";
import { ChatActorAvatar } from "@/components/chat/rows/ChatActorAvatar";
import { ChatActorChip } from "@/components/chat/rows/ChatActorChip";
import { FaceStack } from "@/components/chat/rows/FaceStack";
import { profileMemberId } from "@/components/chat/rows/profileMember";
import { GlassSheet } from "@/components/native/GlassSheet";
import { useProfileCard } from "@/components/profileCard/ProfileCardProvider";
import { haptics } from "@/lib/haptics";

const FACES = 4;
const ROW_AVATAR_SIZE = 24;
const PERSON_ROW_HEIGHT = 44;
const LIST_MAX_SHARE = 0.75;
const LIST_PADDING = { paddingHorizontal: 12, paddingBottom: 24 } as const;

const personKey = ({ author }: PanePerson) => author.actorId;

const renderFace = ({ author }: PanePerson, size: number) => (
  <ChatActorAvatar identity={author.identity} size={size} />
);

const roleOf = ({ author, waiting, started }: PanePerson) => {
  if (waiting) {
    return author.isViewer
      ? m.circle_chat_pane_people_waiting_you()
      : m.circle_chat_pane_people_waiting();
  }

  return started ? m.circle_chat_pane_people_started() : null;
};

interface PersonRowProps {
  person: PanePerson;
  onOpen: (memberId: string) => void;
}

const PersonRow = ({ person, onOpen }: PersonRowProps) => {
  const role = roleOf(person);
  const memberId = profileMemberId(person.author.identity);

  return (
    <Pressable
      accessibilityRole={memberId === null ? undefined : "button"}
      disabled={memberId === null}
      onPress={() => (memberId === null ? undefined : onOpen(memberId))}
      className="min-h-11 min-w-0 flex-row items-center gap-2.5 rounded-lg px-2.5 py-1.5 active:bg-muted"
    >
      <ChatActorAvatar identity={person.author.identity} size={ROW_AVATAR_SIZE} presence />
      <Text
        numberOfLines={1}
        className="min-w-0 shrink font-medium text-[13px] text-foreground leading-5"
      >
        {person.author.name}
      </Text>
      <ChatActorChip identity={person.author.identity} />
      {role === null ? null : (
        <Text
          className={cn(
            "ml-auto shrink-0 text-[11px] leading-4",
            person.waiting ? "text-amber-700 dark:text-amber-400" : "text-muted-foreground",
          )}
        >
          {role}
        </Text>
      )}
    </Pressable>
  );
};

export interface PanePeopleProps {
  people: ReadonlyArray<PanePerson>;
  className?: string;
}

export const PanePeople = ({ people, className }: PanePeopleProps) => {
  const profileCard = useProfileCard();
  const { height } = useWindowDimensions();
  const [open, setOpen] = useState(false);

  if (people.length === 0) return null;

  const faces = people.slice(0, FACES);
  const label = m.circle_chat_pane_people_label({ count: people.length });
  const listHeight = Math.min(
    people.length * PERSON_ROW_HEIGHT + LIST_PADDING.paddingBottom,
    height * LIST_MAX_SHARE,
  );

  const openProfile = (memberId: string) => {
    setOpen(false);
    profileCard.open({ memberId });
  };

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        hitSlop={6}
        onPress={() => {
          haptics.tap();
          setOpen(true);
        }}
        className={cn("h-7 shrink-0 justify-center rounded-full px-1 active:bg-muted", className)}
        testID="panePeople"
      >
        <FaceStack
          faces={faces}
          keyOf={personKey}
          renderFace={renderFace}
          size="sm"
          overflow={people.length - faces.length}
        />
      </Pressable>
      <GlassSheet open={open} onClose={() => setOpen(false)} testID="panePeopleSheet">
        <View accessibilityLabel={label} style={{ height: listHeight }}>
          <LegendList
            data={people}
            extraData={profileCard}
            keyExtractor={personKey}
            estimatedItemSize={PERSON_ROW_HEIGHT}
            recycleItems
            renderItem={({ item }) => <PersonRow person={item} onOpen={openProfile} />}
            contentContainerStyle={LIST_PADDING}
          />
        </View>
      </GlassSheet>
    </>
  );
};
