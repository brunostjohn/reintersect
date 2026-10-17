import type { SearchMorphView, TabBarItem } from "@/components/tabBar/types";

export interface PanelMorphContentProps {
  readonly item: TabBarItem | undefined;
  readonly slot: number;
  readonly slotWidth: number;
  readonly lit: boolean;
  readonly fieldWidth: number;
  readonly morph: SearchMorphView;
}

export const PanelMorphContent = (_props: PanelMorphContentProps) => null;
