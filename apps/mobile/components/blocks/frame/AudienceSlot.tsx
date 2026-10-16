import type { NodeRendererProps } from "@reintersect/tiptap/react-native";
import {
  AudienceSlotAttrsSchema,
  sanitizeBlockUiDocument,
} from "@reintersect/tiptap/isomorphic/blockUi";
import {
  decodeAttrs,
  flowEntries,
  hasBlockUiContent,
  tabsKeysOf,
} from "@reintersect/tiptap/isomorphic/blockUiView";
import { Array, Option } from "effect";
import { useMemo } from "react";
import { BlockUiContent } from "@/components/blocks/core/BlockUiTree";
import {
  AudienceSlotsContext,
  TabsKeysContext,
  useAudienceSlots,
} from "@/components/blocks/core/context";
import { FlowChildren, useFlowChildren } from "@/components/blocks/core/FlowChildren";
import { ActionScopeContext } from "@/components/blocks/core/primary";

export const AudienceSlotNode = ({ node }: NodeRendererProps) => {
  const slots = useAudienceSlots();
  const slot = Option.getOrUndefined(decodeAttrs(AudienceSlotAttrsSchema, node.attrs))?.slot;
  const tree = slot === undefined ? undefined : slots.treeOf(slot);
  const document = useMemo(
    () => (tree === undefined ? undefined : sanitizeBlockUiDocument(tree)),
    [tree],
  );
  const flow = useFlowChildren(document?.content);
  const entries = useMemo(() => flowEntries(flow), [flow]);
  const entered = useMemo(() => (slot === undefined ? slots : slots.enter(slot)), [slots, slot]);
  const tabsKeys = useMemo(
    () => (document && slot !== undefined ? tabsKeysOf(document, slot) : undefined),
    [document, slot],
  );

  if (!(document && hasBlockUiContent(document))) return null;

  return (
    <AudienceSlotsContext value={entered}>
      <TabsKeysContext value={tabsKeys}>
        <ActionScopeContext value="root">
          <FlowChildren entries={entries}>
            {Array.map(document.content, (child, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: slot content is positional and FlowChildren keys each entry
              <BlockUiContent key={index} nodes={[child]} parent={document} />
            ))}
          </FlowChildren>
        </ActionScopeContext>
      </TabsKeysContext>
    </AudienceSlotsContext>
  );
};
