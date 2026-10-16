import type { BlockNodeRenderers } from "@/components/blocks/core/types";
import { ActionsNode } from "./BlockActionZone";
import { ButtonNode } from "./BlockButton";
import { MenuNode } from "./BlockMenu";
import { TabPanelNode, TabsNode } from "./BlockTabs";

export const actionNodes: BlockNodeRenderers = {
  uiButton: ButtonNode,
  uiActions: ActionsNode,
  uiMenu: MenuNode,
  uiTabs: TabsNode,
  uiTab: TabPanelNode,
};
