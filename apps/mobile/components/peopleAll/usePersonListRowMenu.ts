import type { Favourites } from "@/components/home/homeMenuSections";
import type { NativeMenuItem } from "@/components/native/types";
import type { NamedPeopleSignal } from "./types";
import type { PersonPins } from "./usePersonPins";
import { m } from "@reintersect/copy/messages";
import { Array } from "effect";
import { withCustomMute } from "@/components/circlesAll/circleMuteMenu";
import { menuSection } from "@/components/home/homeMenuSections";
import { usePersonRowMenu } from "@/components/home/usePersonRowMenu";

interface PersonListRowMenuOptions {
  readonly signal: NamedPeopleSignal;
  readonly favourites: Favourites;
  readonly pins: PersonPins;
  readonly onCustomMute?: () => void;
}

const pinItem = (pins: PersonPins, personId: string): NativeMenuItem =>
  pins.isPinned(personId)
    ? { icon: "pin-off", label: m.mobile_people_unpin(), onPress: () => pins.unpin(personId) }
    : {
        disabled: pins.full,
        icon: "pin",
        label: m.mobile_people_pin(),
        onPress: () => pins.pin(personId),
        subtitle: pins.full ? m.people_actions_pins_full() : undefined,
      };

export const usePersonListRowMenu = ({
  signal,
  favourites,
  pins,
  onCustomMute,
}: PersonListRowMenuOptions) => {
  const { personId, person } = signal;
  const rowSections = usePersonRowMenu({
    conversation: person.fromConversations[0],
    favourites,
    personId,
  });
  const sections = Array.map(
    rowSections,
    (section): NativeMenuItem =>
      section.submenu === undefined
        ? section
        : { ...section, submenu: withCustomMute(section.submenu, onCustomMute) },
  );
  const lead = favourites.ready ? 1 : 0;

  return [
    ...sections.slice(0, lead),
    ...menuSection([pinItem(pins, personId)]),
    ...sections.slice(lead),
  ];
};
