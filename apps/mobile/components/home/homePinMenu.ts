import type { NativeMenuItem } from "@/components/native/types";
import type { PinStep } from "./pinReorder";
import type { PinMove } from "./usePinMoves";
import { m } from "@reintersect/copy/messages";
import { Array, Option } from "effect";
import { pinStepMove } from "./pinReorder";

interface PinStepItem {
  readonly direction: PinStep;
  readonly label: () => string;
  readonly icon: NativeMenuItem["icon"];
}

const PERSON_PIN_STEPS: ReadonlyArray<PinStepItem> = [
  { direction: "up", label: m.people_actions_move_pin_up, icon: "arrow-up" },
  { direction: "down", label: m.people_actions_move_pin_down, icon: "arrow-down" },
];

export const reorderPinsItem = (onPress: () => void): NativeMenuItem => ({
  icon: "chevrons-up-down",
  label: m.mobile_home_pins_reorder(),
  onPress,
});

interface PersonPinStepItemsOptions {
  readonly pinnedIds: ReadonlyArray<string>;
  readonly personId: string;
  readonly onMove: (move: PinMove) => void;
}

export const personPinStepItems = ({ pinnedIds, personId, onMove }: PersonPinStepItemsOptions) =>
  Array.filterMap(PERSON_PIN_STEPS, ({ direction, label, icon }) =>
    Option.map(
      pinStepMove({ ids: pinnedIds, id: personId, direction }),
      (neighbours): NativeMenuItem => ({
        icon,
        label: label(),
        onPress: () => onMove({ id: personId, ...neighbours, method: "menu" }),
      }),
    ),
  );

interface WithPinItemsOptions {
  readonly sections: ReadonlyArray<NativeMenuItem>;
  readonly favouritesReady: boolean;
  readonly items: ReadonlyArray<NativeMenuItem>;
}

export const withPinItems = ({ sections, favouritesReady, items }: WithPinItemsOptions) => {
  const pinSection = favouritesReady ? 1 : 0;

  return Array.map(sections, (section, index) =>
    index === pinSection && section.submenu !== undefined && items.length > 0
      ? { ...section, submenu: [...section.submenu, ...items] }
      : section,
  );
};
