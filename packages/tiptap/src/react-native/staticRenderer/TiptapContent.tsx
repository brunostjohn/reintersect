import type { JSONContent } from "@tiptap/core";
import type { JSONMark, RenderableJSONContent } from "./types";
import { TextClassContext } from "@reintersect/ui-react-native";
import { renderJSONContentToReactElement } from "@tiptap/static-renderer/json/react";
import { useMemo } from "react";
import { View } from "react-native";
import { AgentBlockNode, IntegrationBlockNode, PollNode } from "./embedNodes";
import {
  BoldMark,
  CodeMark,
  ItalicMark,
  LinkMark,
  ProvenanceMark,
  StrikeMark,
  TextReactionMark,
  UnderlineMark,
} from "./marks";
import { FileNode, FilePlaceholderNode, ImageNode, ImagePlaceholderNode } from "./mediaNodes";
import { MentionNode } from "./mentionNode";
import {
  BlockquoteNode,
  BulletListNode,
  CodeBlockNode,
  DocNode,
  EmojiNode,
  HardBreakNode,
  HeadingNode,
  HorizontalRuleNode,
  ListItemNode,
  OrderedListNode,
  ParagraphNode,
  TextNode,
  UnhandledNode,
} from "./nodes";
import { QuoteNode } from "./quoteNode";
import { ExternalReferenceNode, MediaPlaceholderNode, ReferenceBlockNode } from "./referenceNodes";
import {
  CustomEmojiNode,
  DetailsContentNode,
  DetailsNode,
  DetailsSummaryNode,
  VideoMomentNode,
  VideoNode,
  VideoPlaceholderNode,
  VoiceMemoNode,
} from "./richNodes";
import { TableNode, TablePartNode } from "./tableNodes";

const nodeMapping = {
  agentBlock: AgentBlockNode,
  blockquote: BlockquoteNode,
  bulletList: BulletListNode,
  codeBlock: CodeBlockNode,
  customEmoji: CustomEmojiNode,
  details: DetailsNode,
  detailsContent: DetailsContentNode,
  detailsSummary: DetailsSummaryNode,
  doc: DocNode,
  emoji: EmojiNode,
  externalReference: ExternalReferenceNode,
  file: FileNode,
  filePlaceholder: FilePlaceholderNode,
  hardBreak: HardBreakNode,
  heading: HeadingNode,
  horizontalRule: HorizontalRuleNode,
  image: ImageNode,
  imagePlaceholder: ImagePlaceholderNode,
  integrationBlock: IntegrationBlockNode,
  listItem: ListItemNode,
  mediaPlaceholder: MediaPlaceholderNode,
  mention: MentionNode,
  orderedList: OrderedListNode,
  paragraph: ParagraphNode,
  poll: PollNode,
  quote: QuoteNode,
  referenceBlock: ReferenceBlockNode,
  table: TableNode,
  tableCell: TablePartNode,
  tableHeader: TablePartNode,
  tableRow: TablePartNode,
  text: TextNode,
  video: VideoNode,
  videoMoment: VideoMomentNode,
  videoPlaceholder: VideoPlaceholderNode,
  voiceMemo: VoiceMemoNode,
};

const markMapping = {
  bold: BoldMark,
  code: CodeMark,
  italic: ItalicMark,
  link: LinkMark,
  provenance: ProvenanceMark,
  strike: StrikeMark,
  textReaction: TextReactionMark,
  underline: UnderlineMark,
};

const UnhandledMark = ({ children }: { children?: React.ReactNode }) => <>{children}</>;

export interface TiptapContentProps {
  content: JSONContent | null | undefined;
  className?: string;
  textClassName?: string;
}

export const TiptapContent = ({ content, className, textClassName }: TiptapContentProps) => {
  const element = useMemo(() => {
    if (!content) return null;

    return renderJSONContentToReactElement<JSONMark, RenderableJSONContent>({
      markMapping,
      nodeMapping,
      unhandledMark: UnhandledMark,
      unhandledNode: UnhandledNode,
    })({ content: content as RenderableJSONContent });
  }, [content]);

  if (!element) return null;

  return (
    <TextClassContext.Provider value={textClassName}>
      <View className={className}>{element}</View>
    </TextClassContext.Provider>
  );
};
