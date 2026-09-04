import type { Component } from "svelte";
import type { StarterCategory } from "./engine";
import ListChecks from "@lucide/svelte/icons/list-checks";
import MessagesSquare from "@lucide/svelte/icons/messages-square";
import Sparkles from "@lucide/svelte/icons/sparkles";
import SquareTerminal from "@lucide/svelte/icons/square-terminal";

export interface StarterCategoryStyle {
  readonly Icon: Component<{ class?: string }>;
  readonly discClass: string;
}

export const STARTER_CATEGORY_STYLES: Record<StarterCategory, StarterCategoryStyle> = {
  discuss: {
    Icon: MessagesSquare,
    discClass: "bg-blue-500/50 text-blue-950 dark:text-blue-100",
  },
  decide: {
    Icon: ListChecks,
    discClass: "bg-amber-500/50 text-amber-950 dark:text-amber-100",
  },
  do: {
    Icon: SquareTerminal,
    discClass: "bg-emerald-500/50 text-emerald-950 dark:text-emerald-100",
  },
  generic: {
    Icon: Sparkles,
    discClass: "bg-pink-500/50 text-pink-950 dark:text-pink-100",
  },
};
