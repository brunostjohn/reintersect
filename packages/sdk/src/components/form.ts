import type { ReintersectChild } from "@reintersect/jsx";
import type { ActionRef, Field, Fields, FormActionRef } from "./handles";
import type { AudienceProps, DateValue } from "./vocabulary";
import { Array, Option, pipe, Record } from "effect";
import { audienceAttr, catalogElement, fieldAttr, isoDate } from "./element";
import { actionRefData, FIELD_KEY } from "./handles";

export interface FormProps<In> extends AudienceProps {
  readonly action: FormActionRef<In>;
  readonly submitLabel: string;
  readonly children: (fields: Fields<In>) => ReintersectChild;
}

interface FieldBase extends AudienceProps {
  readonly label: string;
}

export interface ToggleProps extends FieldBase {
  readonly field: Field<boolean | undefined>;
  readonly description?: string;
  readonly value?: boolean;
}

export interface TextInputProps extends FieldBase {
  readonly field: Field<string | undefined>;
  readonly placeholder?: string;
  readonly multiline?: boolean;
  readonly required?: boolean;
  readonly maxLength?: number;
  readonly value?: string;
}

export interface DateTimePickerProps extends FieldBase {
  readonly field: Field<string | Date | undefined>;
  readonly mode?: "date" | "datetime";
  readonly required?: boolean;
  readonly value?: DateValue;
  readonly min?: DateValue;
  readonly max?: DateValue;
}

interface SelectBase<V extends string> extends FieldBase {
  readonly field: Field<V | undefined>;
  readonly placeholder?: string;
  readonly value?: NoInfer<V>;
}

export type SelectProps<V extends string> = SelectBase<V> &
  (
    | { readonly options: { readonly [K in NoInfer<V>]: string }; readonly selectedLabel?: never }
    | { readonly options: ActionRef<false>; readonly selectedLabel?: string }
  );

const formFields = (action: unknown) =>
  pipe(
    actionRefData(action),
    Option.map((ref) =>
      pipe(
        ref["~reintersect/action"].fields,
        Array.map((name) => [name, { [FIELD_KEY]: name }] as const),
        Record.fromEntries,
      ),
    ),
    Option.getOrThrowWith(
      () => new TypeError("<Form> action must be a bound action that declares an input schema."),
    ),
  );

const fieldBase = (component: string, props: FieldBase & { readonly field: unknown }) => ({
  audience: audienceAttr(props.audience),
  input: fieldAttr(component, props.field),
  label: props.label,
});

export const Form = <In>({ action, audience, children, submitLabel }: FormProps<In>) => {
  const fields = formFields(action) as Fields<In>;

  return catalogElement("uiForm", { action, audience: audienceAttr(audience) }, [
    children(fields),
    catalogElement("uiActions", {}, [
      catalogElement("uiButton", { buttonType: "submit", label: submitLabel }),
    ]),
  ]);
};

export const Toggle = (props: ToggleProps) =>
  catalogElement("uiToggle", {
    ...fieldBase("Toggle", props),
    description: props.description,
    scope: "viewer",
    value: props.value,
  });

export const TextInput = (props: TextInputProps) =>
  catalogElement("uiTextInput", {
    ...fieldBase("TextInput", props),
    maxLength: props.maxLength,
    multiline: props.multiline,
    placeholder: props.placeholder,
    required: props.required,
    value: props.value,
  });

export const DateTimePicker = (props: DateTimePickerProps) =>
  catalogElement("uiDateTimePicker", {
    ...fieldBase("DateTimePicker", props),
    max: isoDate(props.max),
    min: isoDate(props.min),
    mode: props.mode,
    required: props.required,
    value: isoDate(props.value),
  });

const isSearchAction = (options: unknown): options is ActionRef<false> =>
  Option.isSome(actionRefData(options));

const selectOptions = <V extends string>(options: SelectProps<V>["options"]) =>
  isSearchAction(options)
    ? { search: options }
    : {
        options: pipe(
          Record.toEntries<string, string>(options),
          Array.map(([value, label]) => ({ label, value })),
        ),
      };

export const Select = <V extends string>(props: SelectProps<V>) =>
  catalogElement("uiSelect", {
    ...fieldBase("Select", props),
    ...selectOptions(props.options),
    placeholder: props.placeholder,
    scope: "viewer",
    selectedLabel: props.selectedLabel,
    value: props.value,
  });
