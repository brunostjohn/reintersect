import type { ChoiceOptionView, ChoiceResult } from "@reintersect/tiptap/isomorphic/blockUiView";
import type { ReactNode } from "react";
import type { ChoiceInputs } from "./types";
import { m } from "@reintersect/copy/messages";
import { formatBlockNumber } from "@reintersect/tiptap/isomorphic/blockUiView";
import { Pressable } from "react-native";
import { LabelRevealContext, useLabelReveal } from "@/components/blocks/core/BlockLabel";

const resultText = (result: ChoiceResult) => {
  const count = m.integration_blocks_interactive_choice_count({ count: result.count });

  return result.leading ? `${count}, ${m.integration_blocks_interactive_choice_leading()}` : count;
};

export const choiceCountText = (result: ChoiceResult) =>
  formatBlockNumber({ value: result.count, density: "full", hydrated: true }).text;

export interface ChoicePressableProps {
  readonly option: ChoiceOptionView;
  readonly checked: boolean;
  readonly inputs: ChoiceInputs | undefined;
  readonly className: string;
  readonly children: ReactNode;
}

export const ChoicePressable = ({
  option,
  checked,
  inputs,
  className,
  children,
}: ChoicePressableProps) => {
  const { reveal, onLongPress } = useLabelReveal();
  const role = inputs?.multiple ? "checkbox" : "radio";
  const enabled = inputs?.enabled === true;

  return (
    <LabelRevealContext value={enabled ? reveal : undefined}>
      <Pressable
        testID={`choice-${option.value}`}
        disabled={!enabled}
        onPress={() => inputs?.onPress(option.value)}
        onLongPress={onLongPress}
        accessibilityRole={inputs ? role : undefined}
        accessibilityLabel={option.label}
        accessibilityHint={option.description}
        accessibilityValue={option.result ? { text: resultText(option.result) } : undefined}
        accessibilityState={{ checked, disabled: inputs !== undefined && !inputs.enabled }}
        className={className}
      >
        {children}
      </Pressable>
    </LabelRevealContext>
  );
};
