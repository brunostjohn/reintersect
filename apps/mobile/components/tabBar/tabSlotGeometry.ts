import type { TabEntryId } from "@/lib/tabBar/types";

export const TAB_ROW_INSET = 6;
export const TAB_CAPSULE_INSET = 4;

export interface TabSlotWidthOptions {
  readonly width: number;
  readonly slots: number;
}

export const tabSlotWidth = ({ width, slots }: TabSlotWidthOptions) =>
  slots > 0 ? Math.max(width - TAB_ROW_INSET * 2, 0) / slots : 0;

export interface TabSlotPointOptions {
  readonly x: number;
  readonly slotWidth: number;
  readonly slots: number;
}

export const tabSlotAt = ({ x, slotWidth, slots }: TabSlotPointOptions) => {
  "worklet";
  if (slotWidth <= 0 || slots <= 0) return -1;
  const index = Math.floor((x - TAB_ROW_INSET) / slotWidth);

  return Math.min(Math.max(index, 0), slots - 1);
};

export const tabCapsuleTrack = ({ x, slotWidth, slots }: TabSlotPointOptions) => {
  "worklet";
  if (slotWidth <= 0 || slots <= 0) return 0;
  const centred = (x - TAB_ROW_INSET) / slotWidth - 0.5;

  return Math.min(Math.max(centred, 0), slots - 1);
};

export interface RestTabSlotOptions {
  readonly bar: ReadonlyArray<TabEntryId>;
  readonly currentId: TabEntryId | undefined;
  readonly open: boolean;
}

export const restTabSlot = ({ bar, currentId, open }: RestTabSlotOptions) => {
  if (open) return bar.length;
  if (currentId === undefined) return -1;

  return bar.indexOf(currentId);
};
