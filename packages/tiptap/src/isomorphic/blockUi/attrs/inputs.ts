import { Array, Schema } from "effect";
import { normalizedLabel } from "./text.ts";
import {
  ActionRefAttrSchema,
  audienceField,
  DescriptionSchema,
  InputNameSchema,
  IsoDateSchema,
  IsoDateTimeSchema,
  KeySchema,
  LongTextSchema,
  ShortLabelSchema,
} from "./vocabulary.ts";

export const SELECT_MAX_OPTIONS = 100;
export const TEXT_INPUT_MAX_LENGTH = 2000;

export const InputScopeSchema = Schema.Literal("viewer", "shared");

const fieldFields = {
  ...audienceField,
  input: InputNameSchema,
  label: ShortLabelSchema,
};

const isUnique = (values: ReadonlyArray<string>) => Array.dedupe(values).length === values.length;

export const FormAttrsSchema = Schema.Struct({ ...audienceField, action: ActionRefAttrSchema });

export const ChoiceGroupAttrsSchema = Schema.Struct({
  ...fieldFields,
  multiple: Schema.optional(Schema.Boolean),
  appearance: Schema.Literal("list", "segmented", "chips"),
  scope: InputScopeSchema,
  results: Schema.Literal("none", "host", "integration"),
  anonymous: Schema.optional(Schema.Boolean),
  clearable: Schema.optional(Schema.Boolean),
  onChange: Schema.optional(ActionRefAttrSchema),
  value: Schema.optional(Schema.Array(KeySchema)),
}).pipe(
  Schema.filter(
    ({ multiple, value = [] }) =>
      multiple === true || value.length <= 1 || "Single-choice groups hold at most one value",
  ),
);

export const ChoiceAttrsSchema = Schema.Struct({
  value: KeySchema,
  label: ShortLabelSchema,
  description: Schema.optional(DescriptionSchema),
  count: Schema.optional(Schema.NonNegativeInt),
});

const SelectOptionSchema = Schema.Struct({
  value: KeySchema,
  label: ShortLabelSchema,
  group: Schema.optional(ShortLabelSchema),
});

export const SelectAttrsSchema = Schema.Struct({
  ...fieldFields,
  scope: InputScopeSchema,
  placeholder: Schema.optional(ShortLabelSchema),
  options: Schema.optional(
    Schema.Array(SelectOptionSchema).pipe(Schema.minItems(1), Schema.maxItems(SELECT_MAX_OPTIONS)),
  ),
  search: Schema.optional(ActionRefAttrSchema),
  onChange: Schema.optional(ActionRefAttrSchema),
  value: Schema.optional(KeySchema),
  selectedLabel: Schema.optional(ShortLabelSchema),
}).pipe(
  Schema.filter(({ options, search }) =>
    options !== undefined || search !== undefined ? true : "Selects need options or a search",
  ),
  Schema.filter(({ options = [], search, value }) =>
    value === undefined ||
    search !== undefined ||
    Array.some(options, (option) => option.value === value)
      ? true
      : "Select value must be one of its options",
  ),
  Schema.filter(
    ({ options = [] }) =>
      isUnique(Array.map(options, ({ value }) => value)) || "Select option values must be unique",
  ),
  Schema.filter(
    ({ options = [] }) =>
      isUnique(Array.map(options, ({ label }) => normalizedLabel(label))) ||
      "Select option labels must be unique",
  ),
  Schema.filter(
    ({ search, selectedLabel }) =>
      selectedLabel === undefined ||
      search !== undefined ||
      "Only search selects take a selectedLabel",
  ),
  Schema.filter(
    ({ search, value, selectedLabel }) =>
      search === undefined ||
      value === undefined ||
      selectedLabel !== undefined ||
      "A search select's value needs its selectedLabel",
  ),
);

export const ToggleAttrsSchema = Schema.Struct({
  ...fieldFields,
  scope: InputScopeSchema,
  description: Schema.optional(DescriptionSchema),
  value: Schema.optional(Schema.Boolean),
  onChange: Schema.optional(ActionRefAttrSchema),
});

export const TextInputAttrsSchema = Schema.Struct({
  ...fieldFields,
  placeholder: Schema.optional(ShortLabelSchema),
  multiline: Schema.optional(Schema.Boolean),
  required: Schema.optional(Schema.Boolean),
  maxLength: Schema.optional(Schema.Int.pipe(Schema.between(1, TEXT_INPUT_MAX_LENGTH))),
  value: Schema.optional(LongTextSchema),
});

const DateTimeValueSchema = Schema.Union(IsoDateSchema, IsoDateTimeSchema);

export const DateTimePickerAttrsSchema = Schema.Struct({
  ...fieldFields,
  mode: Schema.optional(Schema.Literal("date", "datetime")),
  required: Schema.optional(Schema.Boolean),
  value: Schema.optional(DateTimeValueSchema),
  min: Schema.optional(DateTimeValueSchema),
  max: Schema.optional(DateTimeValueSchema),
});

export type InputScope = typeof InputScopeSchema.Type;
export type FormAttrs = typeof FormAttrsSchema.Type;
export type ChoiceGroupAttrs = typeof ChoiceGroupAttrsSchema.Type;
export type ChoiceAttrs = typeof ChoiceAttrsSchema.Type;
export type SelectOption = typeof SelectOptionSchema.Type;
export type SelectAttrs = typeof SelectAttrsSchema.Type;
export type ToggleAttrs = typeof ToggleAttrsSchema.Type;
export type TextInputAttrs = typeof TextInputAttrsSchema.Type;
export type DateTimePickerAttrs = typeof DateTimePickerAttrsSchema.Type;
