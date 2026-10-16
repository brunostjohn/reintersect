import type { BlockUiNode } from "@reintersect/tiptap/isomorphic/blockUi";
import type {
  JSONMark,
  MarkRendererProps,
  RenderableJSONContent,
} from "@reintersect/tiptap/react-native";
import type { ReactNode } from "react";
import type { BlockFrameHost, BlockNodeRenderers } from "./types";
import { sanitizeBlockUiDocument } from "@reintersect/tiptap/isomorphic/blockUi";
import { hasBlockUiContent } from "@reintersect/tiptap/isomorphic/blockUiView";
import {
  BlockquoteNode,
  BoldMark,
  BulletListNode,
  CodeBlockNode,
  EmojiNode,
  HardBreakNode,
  HeadingNode,
  ItalicMark,
  ListItemNode,
  MentionNode,
  OrderedListNode,
  ParagraphNode,
  StrikeMark,
  TextNode,
  UnhandledNode,
} from "@reintersect/tiptap/react-native";
import * as Sentry from "@sentry/react-native";
import { renderJSONContentToReactElement } from "@tiptap/static-renderer/json/react";
import { useContext, useMemo, useState } from "react";
import { actionNodes } from "@/components/blocks/actions";
import { dataNodes } from "@/components/blocks/data";
import { frameNodes } from "@/components/blocks/frame";
import { inputNodes } from "@/components/blocks/inputs";
import { layoutNodes } from "@/components/blocks/layout";
import { textMarks, textNodes } from "@/components/blocks/text";
import { BlockScope } from "./context";
import { STATIC_SESSION } from "./session";
import { IntegrationBlockStore } from "./store";
import { BlockWidthContext } from "./width";

const renderNothing = () => null;

const blockNodes = (): BlockNodeRenderers => ({
  text: TextNode,
  hardBreak: HardBreakNode,
  mention: MentionNode,
  emoji: EmojiNode,
  paragraph: ParagraphNode,
  heading: HeadingNode,
  bulletList: BulletListNode,
  orderedList: OrderedListNode,
  listItem: ListItemNode,
  blockquote: BlockquoteNode,
  codeBlock: CodeBlockNode,
  ...frameNodes,
  ...layoutNodes,
  ...textNodes,
  ...dataNodes,
  ...actionNodes,
  ...inputNodes,
  uiUnsupported: renderNothing,
  uiUnsupportedInline: renderNothing,
  uiMenuItem: renderNothing,
  uiMenuSeparator: renderNothing,
  uiChoice: renderNothing,
});

const BLOCK_MARKS = {
  bold: BoldMark,
  italic: ItalicMark,
  strike: StrikeMark,
  ...textMarks,
};

const UnhandledMark = ({ children }: MarkRendererProps) => <>{children}</>;

const NO_AUDIENCE_SLOTS: ReadonlyArray<never> = [];

const STANDALONE_FRAME: BlockFrameHost = { bare: true, fromDevInstall: false };

const renderBlockNodes = (nodes: ReadonlyArray<BlockUiNode>, parent?: BlockUiNode) => {
  const render = renderJSONContentToReactElement<JSONMark, RenderableJSONContent>({
    nodeMapping: blockNodes(),
    markMapping: BLOCK_MARKS,
    unhandledNode: UnhandledNode,
    unhandledMark: UnhandledMark,
  });

  return nodes.map((node) =>
    render({
      content: node as RenderableJSONContent,
      parent: parent as RenderableJSONContent | undefined,
    }),
  );
};

export interface BlockUiContentProps {
  readonly nodes: ReadonlyArray<BlockUiNode>;
  readonly parent?: BlockUiNode;
}

export const BlockUiContent = ({ nodes, parent }: BlockUiContentProps) => {
  const elements = useMemo(() => renderBlockNodes(nodes, parent), [nodes, parent]);

  return <>{elements}</>;
};

const StandaloneScope = ({ frame, children }: { frame: BlockFrameHost; children: ReactNode }) => {
  const [store] = useState(() => new IntegrationBlockStore("standalone"));

  return (
    <BlockScope
      session={STATIC_SESSION}
      store={store}
      frame={frame}
      audienceSlots={NO_AUDIENCE_SLOTS}
    >
      {children}
    </BlockScope>
  );
};

export interface BlockUiTreeProps {
  readonly tree: unknown;
  readonly fallback?: ReactNode;
  readonly standalone?: boolean;
  readonly frame?: BlockFrameHost;
  readonly width?: number;
}

export const BlockUiTree = ({
  tree,
  fallback,
  standalone = false,
  frame,
  width,
}: BlockUiTreeProps) => {
  const outerWidth = useContext(BlockWidthContext);
  const element = useMemo(() => {
    const document = sanitizeBlockUiDocument(tree);

    return hasBlockUiContent(document) ? renderBlockNodes([document]) : undefined;
  }, [tree]);

  if (!element) return <>{fallback}</>;

  const rendered = (
    <BlockWidthContext value={width ?? outerWidth}>
      <Sentry.ErrorBoundary fallback={() => <>{fallback}</>}>{element}</Sentry.ErrorBoundary>
    </BlockWidthContext>
  );

  return standalone ? (
    <StandaloneScope frame={frame ?? STANDALONE_FRAME}>{rendered}</StandaloneScope>
  ) : (
    rendered
  );
};
