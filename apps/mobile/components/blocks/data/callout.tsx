import type { CalloutAttrs } from "@reintersect/tiptap/isomorphic/blockUi";
import type { ToneRole } from "@reintersect/tiptap/isomorphic/blockUiView";
import type { NodeRendererProps } from "@reintersect/tiptap/react-native";
import { CalloutAttrsSchema } from "@reintersect/tiptap/isomorphic/blockUi";
import { decodeAttrs, TONE_ROLES } from "@reintersect/tiptap/isomorphic/blockUiView";
import { cn } from "@reintersect/ui-react-native";
import { Option } from "effect";
import { View } from "react-native";
import { BlockGlyph } from "@/components/blocks/core/BlockGlyph";
import { BlockIcon } from "@/components/blocks/core/BlockIcon";
import { BlockLabel } from "@/components/blocks/core/BlockLabel";
import { FlowChildren, useFlowEntries } from "@/components/blocks/core/FlowChildren";
import { TONE_CLASSES, useToneInk } from "@/components/blocks/core/tones";
import { BLOCK_UI_TYPE } from "@/components/blocks/core/type";

const CALLOUT_GLYPH_PX = 16;

const NO_ATTRS: Pick<CalloutAttrs, "tone" | "icon" | "title"> = {};

interface CalloutMarkProps {
  readonly role: ToneRole;
  readonly icon: CalloutAttrs["icon"];
}

const CalloutMark = ({ role, icon }: CalloutMarkProps) => {
  const ink = useToneInk(role);
  const { glyph, word } = TONE_ROLES[role];

  if (glyph === undefined && icon === undefined) return null;

  return (
    <View
      accessible={word !== undefined}
      accessibilityRole={word === undefined ? undefined : "text"}
      accessibilityLabel={word?.()}
      className="h-5 shrink-0 justify-center"
    >
      {glyph === undefined && icon !== undefined ? (
        <BlockIcon name={icon} size={CALLOUT_GLYPH_PX} color={ink} />
      ) : null}
      {glyph === undefined ? null : <BlockGlyph name={glyph} size={CALLOUT_GLYPH_PX} color={ink} />}
    </View>
  );
};

export const CalloutNode = ({ node, children }: NodeRendererProps) => {
  const attrs = Option.getOrElse(decodeAttrs(CalloutAttrsSchema, node.attrs), () => NO_ATTRS);
  const role = attrs.tone ?? "neutral";
  const entries = useFlowEntries(node);

  return (
    <View
      className={cn("min-w-0 flex-row gap-2.5 rounded-lg px-3.5 py-3", TONE_CLASSES[role].soft)}
    >
      <CalloutMark role={role} icon={attrs.icon} />
      <View className="min-w-0 flex-1">
        {attrs.title === undefined ? null : (
          <BlockLabel
            labelRole="title"
            text={attrs.title}
            className={BLOCK_UI_TYPE.label}
            boxClassName="mb-1 min-w-0"
          />
        )}
        <FlowChildren entries={entries}>{children}</FlowChildren>
      </View>
    </View>
  );
};
