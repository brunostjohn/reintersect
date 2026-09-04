import type { SetupPart } from "./items";
import type { SetupIcon } from "./stepVisuals";
import Bot from "@lucide/svelte/icons/bot";
import Gavel from "@lucide/svelte/icons/gavel";
import MessagesSquare from "@lucide/svelte/icons/messages-square";

export interface SetupPartDefinition {
  readonly id: SetupPart;
  readonly name: string;
  readonly Icon: SetupIcon;
  readonly on: string;
  readonly ink: string;
  readonly soft: string;
  readonly solid: string;
}

export const SETUP_PART_DEFINITIONS: readonly SetupPartDefinition[] = [
  {
    id: "talk",
    name: "Talk",
    Icon: MessagesSquare,
    on: "People have joined.",
    ink: "text-blue-700 dark:text-blue-300",
    soft: "bg-blue-500/15 dark:bg-blue-400/15",
    solid: "bg-blue-500 text-white",
  },
  {
    id: "decide",
    name: "Decide",
    Icon: Gavel,
    on: "Decisions are being kept.",
    ink: "text-amber-700 dark:text-amber-300",
    soft: "bg-amber-500/15 dark:bg-amber-400/15",
    solid: "bg-amber-500 text-white",
  },
  {
    id: "act",
    name: "Act",
    Icon: Bot,
    on: "Ready to hand work over.",
    ink: "text-emerald-700 dark:text-emerald-300",
    soft: "bg-emerald-500/15 dark:bg-emerald-400/15",
    solid: "bg-emerald-500 text-white",
  },
];

export const SETUP_PART_BY_ID: Record<SetupPart, SetupPartDefinition> = {
  talk: SETUP_PART_DEFINITIONS[0] as SetupPartDefinition,
  decide: SETUP_PART_DEFINITIONS[1] as SetupPartDefinition,
  act: SETUP_PART_DEFINITIONS[2] as SetupPartDefinition,
};
