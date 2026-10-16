import type { BlockUiNode } from "@reintersect/tiptap/isomorphic/blockUi";
import type { NodeRendererProps } from "@reintersect/tiptap/react-native";
import type { ReactNode } from "react";
import type { ActionScope } from "@/components/blocks/core/primary";
import {
  ACTION_BUTTON_TYPES,
  actionZoneEntries,
  hasButtonType,
} from "@reintersect/tiptap/isomorphic/blockUiView";
import { cn } from "@reintersect/ui-react-native";
import { Array } from "effect";
import { useMemo } from "react";
import { View } from "react-native";
import { BlockUiContent } from "@/components/blocks/core/BlockUiTree";
import {
  ControlGroupContext,
  useAudienceSlots,
  useBlockSession,
} from "@/components/blocks/core/context";
import { controlVisibleIn } from "@/components/blocks/core/FlowChildren";
import { ControlFootnote, useDispatchFeedback } from "@/components/blocks/core/feedback";
import { useActionScope, useBlockUiPrimary } from "@/components/blocks/core/primary";
import { useMeasuredWidth } from "@/components/blocks/core/width";
import { ZonePlacementContext } from "./placement";

const ZONE_STACK_BELOW_PX = 280;

export interface BlockActionZoneProps {
  readonly node: BlockUiNode;
  readonly scope: ActionScope;
  readonly children: ReactNode | ReadonlyArray<ReactNode>;
}

export const BlockActionZone = ({ node, scope, children }: BlockActionZoneProps) => {
  const { mode } = useBlockSession();
  const plan = useBlockUiPrimary();
  const slots = useAudienceSlots();
  const feedback = useDispatchFeedback();
  const group = useMemo(() => ({ feedback }), [feedback]);
  const { width, onLayout } = useMeasuredWidth();
  const entries = useMemo(
    () =>
      actionZoneEntries({
        zone: node,
        primary: plan === scope,
        slotNodeOf: (slot) => slots.nodeOf(slot),
        isControlVisible: controlVisibleIn(mode),
      }),
    [node, plan, scope, slots, mode],
  );
  const items = Array.ensure(children);

  const controls: BlockUiNode = { ...node, content: Array.map(entries, (entry) => entry.node) };

  if (entries.length === 0) return null;

  const stacked = width < ZONE_STACK_BELOW_PX;
  const [rest, primary] = Array.partition(
    entries,
    ({ presentation }) => presentation.role === "primary",
  );
  const ordered = stacked ? [...primary, ...rest] : entries;
  const reason =
    mode.kind === "cannot-act" && scope === "root" && hasButtonType(controls, ACTION_BUTTON_TYPES)
      ? mode.reason
      : undefined;

  return (
    <ControlGroupContext value={group}>
      <View className="min-w-0" onLayout={onLayout}>
        <View
          className={cn("min-w-0 gap-2", stacked ? "flex-col" : "flex-row flex-wrap items-center")}
        >
          {ordered.map((entry) => (
            <ZonePlacementContext
              key={entry.index}
              value={{ presentation: entry.presentation, stretch: stacked }}
            >
              {entry.slot === undefined ? (
                items[entry.index]
              ) : (
                <BlockUiContent nodes={[entry.node]} parent={node} />
              )}
            </ZonePlacementContext>
          ))}
        </View>
        <ControlFootnote feedback={feedback} reason={reason} />
      </View>
    </ControlGroupContext>
  );
};

export const ActionsNode = ({ node, children }: NodeRendererProps) => {
  const scope = useActionScope() ?? "root";

  return (
    <BlockActionZone node={node} scope={scope}>
      {children}
    </BlockActionZone>
  );
};
