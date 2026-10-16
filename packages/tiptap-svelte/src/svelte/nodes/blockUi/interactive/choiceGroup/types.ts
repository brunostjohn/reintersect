export interface ChoiceInputs {
  readonly name: string;
  readonly multiple: boolean;
  readonly invalid: boolean;
  readonly onToggle: (value: string, checked: boolean) => void;
}
