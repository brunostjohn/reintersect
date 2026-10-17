import type { AvatarUser } from "@/components/AvatarWrapper";
import type { FavouritePlacement, Favourites } from "@/components/home/homeMenuSections";
import type { HomePersonConversation } from "@/components/home/types";
import type { PersonPins } from "@/components/peopleAll/usePersonPins";
import type { StatusCustomEmojiLookup } from "@/components/peopleAll/useStatusCustomEmoji";
import { personPinItem, withPinSection } from "@/components/home/favouritePinItems";
import { HomePersonRowView } from "@/components/home/HomePersonRowView";
import { usePersonRowMenu } from "@/components/home/usePersonRowMenu";

export interface HomePersonRowProps {
  personId: string;
  name: string;
  user: AvatarUser;
  customEmojiById: StatusCustomEmojiLookup;
  conversation: HomePersonConversation | undefined;
  favourites: Favourites;
  placement: FavouritePlacement;
  pins: PersonPins;
}

export const HomePersonRow = ({
  personId,
  name,
  user,
  customEmojiById,
  conversation,
  favourites,
  placement,
  pins,
}: HomePersonRowProps) => {
  const sections = usePersonRowMenu({ conversation, favourites, personId, placement });

  return (
    <HomePersonRowView
      testID={`favouriteRow-${personId}`}
      personId={personId}
      name={name}
      user={user}
      customEmojiById={customEmojiById}
      conversation={conversation}
      menuItems={withPinSection({
        sections,
        favouritesReady: favourites.ready,
        item: personPinItem(pins, personId),
      })}
    />
  );
};
