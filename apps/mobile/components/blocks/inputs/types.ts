import type { ChoiceOptionView } from "@reintersect/tiptap/isomorphic/blockUiView";

export interface ChoiceInputs {
  readonly multiple: boolean;
  readonly enabled: boolean;
  readonly onPress: (value: string) => void;
}

export interface ChoiceAppearanceProps {
  readonly options: ReadonlyArray<ChoiceOptionView>;
  readonly selected: ReadonlyArray<string>;
  readonly inputs: ChoiceInputs | undefined;
}

export interface SelectControlProps {
  readonly label: string;
  readonly text: string | undefined;
  readonly placeholder: string;
  readonly disabled: boolean;
  readonly invalid: boolean;
  readonly value: string | null;
}
