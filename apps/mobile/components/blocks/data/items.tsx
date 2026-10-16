import type { BlockUiNode } from "@reintersect/tiptap/isomorphic/blockUi";
import type { NodeRendererProps } from "@reintersect/tiptap/react-native";
import { ItemAttrsSchema } from "@reintersect/tiptap/isomorphic/blockUi";
import { decodeAttrs } from "@reintersect/tiptap/isomorphic/blockUiView";
import { Text, TextClassContext } from "@reintersect/ui-react-native";
import { Array, Option } from "effect";
import { useId, useMemo } from "react";
import { BlockLabel } from "@/components/blocks/core/BlockLabel";
import { BlockUiContent } from "@/components/blocks/core/BlockUiTree";
import { plainTextOf } from "@/components/blocks/core/text";
import { BLOCK_UI_TYPE } from "@/components/blocks/core/type";
import { CodeChipContext } from "@/components/blocks/text/CodeMark";
import { BlockListGrid, BlockListRow } from "./BlockListGrid";
import { LeadingGlyph } from "./inline";
import { ListPreview } from "./ListPreview";

const hasLeading = (item: BlockUiNode) =>
  Array.some(item.content ?? [], (slot) => slot.type === "uiItemLeading");

export const ItemListNode = ({ node, children }: NodeRendererProps) => {
  const reservesLeading = useMemo(() => Array.some(node.content ?? [], hasLeading), [node]);

  return (
    <ListPreview
      node={node}
      list={(content) => (
        <BlockListGrid kind="items" reservesLeading={reservesLeading}>
          {content}
        </BlockListGrid>
      )}
    >
      {children}
    </ListPreview>
  );
};

const slotOf = (node: BlockUiNode, type: string) =>
  Option.getOrUndefined(Array.findFirst(node.content ?? [], (child) => child.type === type));

const slotElement = (slot: BlockUiNode | undefined, parent: BlockUiNode) =>
  slot === undefined ? undefined : <BlockUiContent nodes={[slot]} parent={parent} />;

export const ItemNode = ({ node }: NodeRendererProps) => {
  const titleId = useId();
  const href = Option.getOrUndefined(decodeAttrs(ItemAttrsSchema, node.attrs))?.href;
  const slots = useMemo(
    () => ({
      leading: slotOf(node, "uiItemLeading"),
      title: slotOf(node, "uiItemTitle"),
      description: slotOf(node, "uiItemDescription"),
      trailing: slotOf(node, "uiItemTrailing"),
    }),
    [node],
  );

  return (
    <CodeChipContext value={false}>
      <BlockListRow
        titleId={titleId}
        href={href}
        leading={slotElement(slots.leading, node)}
        title={slotElement(slots.title, node)}
        description={slotElement(slots.description, node)}
        trailing={slotElement(slots.trailing, node)}
      />
    </CodeChipContext>
  );
};

export const ItemLeadingNode = ({ node }: NodeRendererProps) => (
  <LeadingGlyph atom={node.content?.[0]} />
);

export const ItemTitleNode = ({ node, children }: NodeRendererProps) => (
  <BlockLabel labelRole="title" text={plainTextOf(node)} className={BLOCK_UI_TYPE.label}>
    {children}
  </BlockLabel>
);

export const ItemDescriptionNode = ({ node, children }: NodeRendererProps) => (
  <TextClassContext value={BLOCK_UI_TYPE.meta}>
    <BlockLabel labelRole="description" text={plainTextOf(node)} boxClassName="mt-0.5 min-w-0">
      {children}
    </BlockLabel>
  </TextClassContext>
);

export const ItemTrailingNode = ({ children }: NodeRendererProps) => (
  <TextClassContext value={`${BLOCK_UI_TYPE.meta} tabular-nums`}>
    <Text numberOfLines={1}>{children}</Text>
  </TextClassContext>
);
