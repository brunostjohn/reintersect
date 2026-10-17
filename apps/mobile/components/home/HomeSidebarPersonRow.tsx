import type { Favourites } from "@/components/home/homeMenuSections";
import type { PinMove } from "@/components/home/usePinMoves";
import type { NamedPeopleSignal } from "@/components/peopleAll/types";
import type { PersonPins } from "@/components/peopleAll/usePersonPins";
import type { StatusCustomEmojiLookup } from "@/components/peopleAll/useStatusCustomEmoji";
import { useHomePersonRows } from "@/components/home/HomeListProvider";
import { HomePersonRowView } from "@/components/home/HomePersonRowView";
import { personPinStepItems, reorderPinsItem, withPinItems } from "@/components/home/homePinMenu";
import { usePersonListRowMenu } from "@/components/peopleAll/usePersonListRowMenu";

export interface SidebarPersonContext {
  readonly favourites: Favourites;
  readonly pins: PersonPins;
  readonly pinnedIds: ReadonlyArray<string>;
  readonly customEmojiById: StatusCustomEmojiLookup;
  readonly onMovePin: (move: PinMove) => void;
  readonly onReorderPins: () => void;
  readonly onCustomMute: (personId: string) => void;
}

export interface HomeSidebarPersonRowProps {
  signal: NamedPeopleSignal;
}

export const HomeSidebarPersonRow = ({ signal }: HomeSidebarPersonRowProps) => {
  const context = useHomePersonRows();
  const { person, personId, name } = signal;
  const pinned = signal.pinPosition !== null;
  const sections = usePersonListRowMenu({
    favourites: context.favourites,
    pins: context.pins,
    signal,
    onCustomMute: () => context.onCustomMute(personId),
  });
  const pinItems = pinned
    ? [
        ...personPinStepItems({
          pinnedIds: context.pinnedIds,
          personId,
          onMove: context.onMovePin,
        }),
        ...(context.pinnedIds.length > 1 ? [reorderPinsItem(context.onReorderPins)] : []),
      ]
    : [];

  return (
    <HomePersonRowView
      testID={`personRow-${personId}`}
      personId={personId}
      name={name}
      user={person.user}
      customEmojiById={context.customEmojiById}
      conversation={person.fromConversations[0]}
      lastMessage={person.fromChatMessages}
      menuItems={withPinItems({
        sections,
        favouritesReady: context.favourites.ready,
        items: pinItems,
      })}
      pinned={pinned}
    />
  );
};
