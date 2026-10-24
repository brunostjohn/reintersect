import type { BlockUiNode } from "@reintersect/tiptap/isomorphic/blockUi";
import type { NodeRendererProps } from "@reintersect/tiptap/react-native";
import type { ReactNode } from "react";
import { sanitizeBlockUiDocument } from "@reintersect/tiptap/isomorphic/blockUi";
import {
  blockAnatomy,
  headingLevels,
  primaryZoneOf,
  sectionStatesOf,
  tabsKeysOf,
} from "@reintersect/tiptap/isomorphic/blockUiView";
import { cn, TextClassContext } from "@reintersect/ui-react-native";
import { Array } from "effect";
import { useMemo } from "react";
import { View } from "react-native";
import {
  BlockSectionsScope,
  HeadingLevelsContext,
  TabsKeysContext,
  useAudienceSlots,
  useBlockFrame,
} from "@/components/blocks/core/context";
import { FlowChildren, useFlowChildren } from "@/components/blocks/core/FlowChildren";
import { ActionScopeContext, BlockUiPrimaryContext } from "@/components/blocks/core/primary";
import { BLOCK_UI_SPACE_CLASS, BLOCK_UI_TYPE } from "@/components/blocks/core/type";
import { BlockWidthContext, useMeasuredWidth } from "@/components/blocks/core/width";
import { BlockInactiveLine } from "@/components/blocks/host/BlockInactiveLine";
import { InkContext } from "@/components/blocks/text/ink";
import { BlockAttribution } from "./BlockAttribution";

const NO_CONTENT: ReadonlyArray<BlockUiNode> = [];

const FRAME_INSET_PX = 34;

const BlockFooter = ({ footer }: { footer: ReactNode }) => {
  const frame = useBlockFrame();

  const attributed = !frame.bare && frame.attribution?.system !== true;
  const inactive = frame.bare ? undefined : frame.inactive;

  if (footer === undefined && !attributed && inactive === undefined) return null;

  return (
    <View
      testID="blockFooter"
      className={cn(
        "min-w-0 gap-2 border-border/70 border-t",
        frame.bare ? "mt-3 pt-2.5" : "px-4 py-2.5",
      )}
    >
      <TextClassContext value={BLOCK_UI_TYPE.meta}>
        <InkContext value="muted">
          {footer}
          {attributed ? (
            <BlockAttribution
              attribution={frame.attribution}
              fromDevInstall={frame.fromDevInstall}
            />
          ) : null}
          {inactive === undefined ? null : (
            <BlockInactiveLine reason={inactive} app={frame.attribution?.name} />
          )}
        </InkContext>
      </TextClassContext>
    </View>
  );
};

export const BlockRootNode = ({ node, children }: NodeRendererProps) => {
  const frame = useBlockFrame();
  const slots = useAudienceSlots();
  const flow = useFlowChildren(node.content);
  const content: ReadonlyArray<BlockUiNode> = node.content ?? NO_CONTENT;
  const slotDocuments = useMemo(
    () => Array.map(slots.trees(), (tree) => sanitizeBlockUiDocument(tree)),
    [slots],
  );
  const anatomy = useMemo(() => blockAnatomy(flow), [flow]);
  const primary = useMemo(
    () =>
      primaryZoneOf({
        content,
        slotTrees: slotDocuments,
        slotTypeOf: flow.slotTypeOf,
        slotNodeOf: flow.slotNodeOf,
        isControlVisible: flow.isControlVisible,
      }),
    [content, slotDocuments, flow],
  );
  const defaults = useMemo(
    () =>
      new Map([
        ...sectionStatesOf(content),
        ...sectionStatesOf(Array.flatMap(slotDocuments, (document) => document.content)),
      ]),
    [content, slotDocuments],
  );
  const tabsKeys = useMemo(() => tabsKeysOf(node, "block"), [node]);
  const levels = useMemo(() => headingLevels(frame.headingBase), [frame.headingBase]);
  const body = useMeasuredWidth(frame.bare ? 0 : FRAME_INSET_PX);
  const items = Array.ensure(children);
  const { header, zone, footer } = anatomy;

  return (
    <BlockSectionsScope defaults={defaults}>
      <TabsKeysContext value={tabsKeys}>
        <BlockUiPrimaryContext value={primary}>
          <ActionScopeContext value="root">
            <HeadingLevelsContext value={levels}>
              <BlockWidthContext value={body.width}>
                <TextClassContext value={BLOCK_UI_TYPE.body}>
                  <View
                    className={cn(
                      "w-full min-w-0",
                      !frame.bare && "rounded-xl border border-border/70",
                    )}
                  >
                    <View className={cn("min-w-0", !frame.bare && "px-4 pt-3.5 pb-4")}>
                      <View onLayout={body.onLayout} className="min-w-0">
                        {header === undefined ? null : items[header]}
                        <FlowChildren entries={anatomy.body}>{items}</FlowChildren>
                        {zone === undefined ? null : (
                          <View
                            testID={`blockZone-${zone.space}`}
                            className={cn("min-w-0", BLOCK_UI_SPACE_CLASS[zone.space])}
                          >
                            {items[zone.index]}
                          </View>
                        )}
                      </View>
                    </View>
                    <BlockFooter footer={footer === undefined ? undefined : items[footer]} />
                  </View>
                </TextClassContext>
              </BlockWidthContext>
            </HeadingLevelsContext>
          </ActionScopeContext>
        </BlockUiPrimaryContext>
      </TabsKeysContext>
    </BlockSectionsScope>
  );
};
