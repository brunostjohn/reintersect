import type { NativeMenuItem } from "@/components/native/types";

export interface DmExtraMenuInput {
  readonly followUp: ReadonlyArray<NativeMenuItem>;
  readonly move: ReadonlyArray<NativeMenuItem>;
  readonly agentReactions: ReadonlyArray<NativeMenuItem>;
}

const NO_ITEMS: ReadonlyArray<NativeMenuItem> = [];

const ungrouped = (items: ReadonlyArray<NativeMenuItem>) =>
  items.flatMap((item) => (item.inline === true ? (item.submenu ?? []) : [item]));

export const dmExtraMenuItems = ({
  followUp,
  move,
  agentReactions,
}: DmExtraMenuInput): ReadonlyArray<NativeMenuItem> => {
  const items = [...ungrouped(followUp), ...move, ...agentReactions];

  return items.length === 0 ? NO_ITEMS : [{ inline: true, label: "", submenu: items }];
};
