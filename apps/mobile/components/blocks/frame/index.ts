import type { BlockNodeRenderers } from "@/components/blocks/core/types";
import { AudienceSlotNode } from "./AudienceSlot";
import { BlockRootNode } from "./BlockRoot";
import { DividerNode, FooterNode } from "./FrameParts";
import { HeaderLeadingNode, HeaderNode, HeaderTitleNode, HeaderTrailingNode } from "./Header";
import { SectionNode } from "./Section";

export const frameNodes: BlockNodeRenderers = {
  uiBlock: BlockRootNode,
  uiHeader: HeaderNode,
  uiHeaderLeading: HeaderLeadingNode,
  uiHeaderTitle: HeaderTitleNode,
  uiHeaderTrailing: HeaderTrailingNode,
  uiSection: SectionNode,
  uiFooter: FooterNode,
  uiDivider: DividerNode,
  uiAudienceSlot: AudienceSlotNode,
};
