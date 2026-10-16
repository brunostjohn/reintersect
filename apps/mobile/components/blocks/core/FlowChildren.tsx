import type { BlockUiNode } from "@reintersect/tiptap/isomorphic/blockUi";
import type { FlowEntry, IntegrationBlockMode } from "@reintersect/tiptap/isomorphic/blockUiView";
import type { ReactNode } from "react";
import {
  flowEntries,
  menuAsButton,
  STATIC_BUTTON_TYPES,
} from "@reintersect/tiptap/isomorphic/blockUiView";
import { cn } from "@reintersect/ui-react-native";
import { Array, Match, Option, Predicate } from "effect";
import { useCallback, useMemo } from "react";
import { View } from "react-native";
import { useAudienceSlots, useBlockSession } from "./context";
import { BLOCK_UI_SPACE_CLASS } from "./type";

const STATIC_HIDDEN: ReadonlyArray<string> = [
  "uiForm",
  "uiToggle",
  "uiTextInput",
  "uiDateTimePicker",
];

const UNRENDERED: BlockUiNode = { type: "uiUnsupported" };

const NO_CONTENT: ReadonlyArray<BlockUiNode> = [];

const isStaticButtonType = (buttonType: unknown) =>
  Predicate.isString(buttonType) && Array.contains(STATIC_BUTTON_TYPES, buttonType);

const showsWhenStatic = (control: BlockUiNode) =>
  Match.value(control.type).pipe(
    Match.when("uiButton", () => isStaticButtonType(control.attrs?.buttonType)),
    Match.when("uiMenu", () =>
      Option.exists(menuAsButton(control), ({ buttonType }) => isStaticButtonType(buttonType)),
    ),
    Match.orElse(() => false),
  );

export const controlVisibleIn = (mode: IntegrationBlockMode) => (control: BlockUiNode) =>
  mode.kind !== "static" || showsWhenStatic(control);

export const useFlowChildren = (content: ReadonlyArray<BlockUiNode> | undefined) => {
  const { mode } = useBlockSession();
  const slots = useAudienceSlots();
  const slotTypeOf = useCallback((slot: string) => slots.typeOf(slot), [slots]);
  const slotNodeOf = useCallback((slot: string) => slots.nodeOf(slot), [slots]);

  return useMemo(
    () => ({
      children: Array.map(
        content ?? NO_CONTENT,
        (node): BlockUiNode =>
          mode.kind === "static" && Array.contains(STATIC_HIDDEN, node.type) ? UNRENDERED : node,
      ),
      slotTypeOf,
      slotNodeOf,
      isControlVisible: controlVisibleIn(mode),
    }),
    [content, mode, slotTypeOf, slotNodeOf],
  );
};

export const useFlowEntries = (node: BlockUiNode) => {
  const options = useFlowChildren(node.content);

  return useMemo(() => flowEntries(options), [options]);
};

export interface FlowChildrenProps {
  readonly entries: ReadonlyArray<FlowEntry>;
  readonly children: ReactNode | ReadonlyArray<ReactNode>;
}

export const FlowChildren = ({ entries, children }: FlowChildrenProps) => {
  const items = Array.ensure(children);

  return entries.map((entry) => (
    <View
      key={entry.index}
      testID={`blockFlow-${entry.space}`}
      className={cn("min-w-0", BLOCK_UI_SPACE_CLASS[entry.space])}
    >
      {items[entry.index]}
    </View>
  ));
};
