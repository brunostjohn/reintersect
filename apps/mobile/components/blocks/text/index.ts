import type { BlockNodeRenderers } from "@/components/blocks/core/types";
import { BlockCodeMark } from "./CodeMark";
import { IconNode } from "./InlineIcon";
import { BlockLinkMark } from "./LinkMark";
import { BlockMentionNode } from "./Mention";
import {
  ProseBlockquoteNode,
  ProseBulletListNode,
  ProseCodeBlockNode,
  ProseHeadingNode,
  ProseListItemNode,
  ProseNode,
  ProseOrderedListNode,
  ProseParagraphNode,
} from "./Prose";
import { DurationNode, QuoteNode, TextBlockNode } from "./TextNodes";
import { TimeNode } from "./Time";

export const textNodes: BlockNodeRenderers = {
  uiText: TextBlockNode,
  uiProse: ProseNode,
  uiQuote: QuoteNode,
  uiTime: TimeNode,
  uiDuration: DurationNode,
  uiIcon: IconNode,
  mention: BlockMentionNode,
  paragraph: ProseParagraphNode,
  heading: ProseHeadingNode,
  bulletList: ProseBulletListNode,
  orderedList: ProseOrderedListNode,
  listItem: ProseListItemNode,
  blockquote: ProseBlockquoteNode,
  codeBlock: ProseCodeBlockNode,
};

export const textMarks = { code: BlockCodeMark, link: BlockLinkMark };
