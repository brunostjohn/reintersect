import type { CirclePins } from "@/components/circlesAll/useCirclePins";
import type { NativeMenuItem } from "@/components/native/types";
import type { PersonPins } from "@/components/peopleAll/usePersonPins";
import { m } from "@reintersect/copy/messages";
import { menuSection } from "./homeMenuSections";

export const circlePinItem = (pins: CirclePins, teamId: string): NativeMenuItem =>
  pins.isPinned(teamId)
    ? { icon: "pin-off", label: m.mobile_circles_unpin(), onPress: () => pins.unpin(teamId) }
    : {
        disabled: pins.full,
        icon: "pin",
        label: m.mobile_circles_pin(),
        onPress: () => pins.pin(teamId),
        subtitle: pins.full ? m.circles_actions_pins_full() : undefined,
      };

export const personPinItem = (pins: PersonPins, personId: string): NativeMenuItem =>
  pins.isPinned(personId)
    ? { icon: "pin-off", label: m.mobile_people_unpin(), onPress: () => pins.unpin(personId) }
    : {
        disabled: pins.full,
        icon: "pin",
        label: m.mobile_people_pin(),
        onPress: () => pins.pin(personId),
        subtitle: pins.full ? m.people_actions_pins_full() : undefined,
      };

interface WithPinSectionOptions {
  readonly sections: ReadonlyArray<NativeMenuItem>;
  readonly favouritesReady: boolean;
  readonly item: NativeMenuItem;
}

export const withPinSection = ({ sections, favouritesReady, item }: WithPinSectionOptions) => {
  const lead = favouritesReady ? 1 : 0;

  return [...sections.slice(0, lead), ...menuSection([item]), ...sections.slice(lead)];
};
