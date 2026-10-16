import type { ActionRef, InputHandle } from "./handles";
import type { AudienceProps } from "./vocabulary";
import { Array, pipe } from "effect";
import { audienceAttr, catalogElement, inputAttr } from "./element";

export interface ChoiceLabel {
  readonly label: string;
  readonly description?: string;
}

export interface ChoiceGroupProps<V extends string> extends AudienceProps {
  readonly input: InputHandle<V>;
  readonly label: string;
  readonly labels: { readonly [K in NoInfer<V>]: string | ChoiceLabel };
  readonly appearance?: "list" | "segmented" | "chips";
  readonly scope?: "viewer" | "shared";
  readonly results?: "none" | "host" | "integration";
  readonly clearable?: boolean;
  readonly onChange?: ActionRef<false>;
}

const choiceLabel = (value: string, label: string | ChoiceLabel | undefined) => {
  if (label === undefined) {
    throw new TypeError(`<ChoiceGroup> labels has no label for the choice "${value}".`);
  }
  return typeof label === "string" ? { label } : label;
};

export const ChoiceGroup = <V extends string>(props: ChoiceGroupProps<V>) => {
  const handle = inputAttr("ChoiceGroup", props.input);
  const labels: Readonly<Record<string, string | ChoiceLabel>> = props.labels;

  return catalogElement(
    "uiChoiceGroup",
    {
      anonymous: handle.anonymous,
      appearance: props.appearance ?? "list",
      audience: audienceAttr(props.audience),
      clearable: props.clearable,
      input: `i:${handle.name}`,
      label: props.label,
      multiple: handle.multiple,
      onChange: props.onChange,
      results: props.results ?? "host",
      scope: props.scope ?? "viewer",
    },
    pipe(
      handle.values,
      Array.map((value) =>
        catalogElement("uiChoice", { value, ...choiceLabel(value, labels[value]) }),
      ),
    ),
  );
};
