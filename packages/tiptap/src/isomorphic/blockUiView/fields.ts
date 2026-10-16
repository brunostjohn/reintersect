import type { BlockUiNode } from "#isomorphic/blockUi/index.ts";
import type { FormFieldKind, FormFieldSpec, IntegrationBlockInputValue } from "./types.ts";
import { m } from "@reintersect/copy/messages";
import { Array, Option, Predicate, pipe, Record, Schema, String } from "effect";
import { InputNameSchema } from "#isomorphic/blockUi/index.ts";

const FIELD_KINDS: { readonly [type: string]: FormFieldKind } = {
  uiTextInput: "text",
  uiDateTimePicker: "date",
  uiChoiceGroup: "choice",
  uiToggle: "toggle",
  uiSelect: "select",
};

const INITIAL_DECODERS: {
  readonly [Kind in FormFieldKind]: (value: unknown) => Option.Option<IntegrationBlockInputValue>;
} = {
  text: Schema.decodeUnknownOption(Schema.String),
  date: Schema.decodeUnknownOption(Schema.NullOr(Schema.String)),
  choice: Schema.decodeUnknownOption(Schema.Array(Schema.String)),
  toggle: Schema.decodeUnknownOption(Schema.Boolean),
  select: Schema.decodeUnknownOption(Schema.NullOr(Schema.String)),
};

const EMPTY_VALUES: { readonly [Kind in FormFieldKind]: IntegrationBlockInputValue } = {
  text: "",
  date: null,
  choice: [],
  toggle: false,
  select: null,
};

const decodeName = Schema.decodeUnknownOption(InputNameSchema);

const isChoiceList = Schema.is(Schema.Array(Schema.String));

const descendants = (node: BlockUiNode): ReadonlyArray<BlockUiNode> =>
  Array.flatMap(node.content ?? [], (child) => [child, ...descendants(child)]);

const fieldOf = (node: BlockUiNode) =>
  pipe(
    Option.fromNullable(FIELD_KINDS[node.type]),
    Option.flatMap((kind) =>
      Option.map(
        decodeName(node.attrs?.input),
        (name): FormFieldSpec => ({
          name,
          kind,
          required: node.attrs?.required === true,
          initial: pipe(
            INITIAL_DECODERS[kind](node.attrs?.value),
            Option.getOrElse(() => EMPTY_VALUES[kind]),
          ),
        }),
      ),
    ),
  );

export const formFields = (form: BlockUiNode) =>
  pipe(
    descendants(form),
    Array.filterMap(fieldOf),
    Array.dedupeWith((left, right) => left.name === right.name),
  );

export const isBlankValue = (value: IntegrationBlockInputValue | undefined) =>
  Predicate.isNullable(value) ||
  (Predicate.isString(value) && String.isEmpty(String.trim(value))) ||
  (isChoiceList(value) && Array.isEmptyReadonlyArray(value));

export const requiredMessage = (kind: FormFieldKind) =>
  kind === "date"
    ? m.integration_blocks_interactive_date_required()
    : m.integration_blocks_interactive_field_required();

export const missingFields = (
  fields: ReadonlyArray<FormFieldSpec>,
  valueOf: (field: FormFieldSpec) => IntegrationBlockInputValue | undefined,
) =>
  Record.fromEntries(
    Array.filterMap(fields, (field) =>
      field.required && isBlankValue(valueOf(field))
        ? Option.some([field.name, requiredMessage(field.kind)] as const)
        : Option.none(),
    ),
  );

export const fieldDefaults = (fields: ReadonlyArray<FormFieldSpec>) =>
  Record.fromEntries(Array.map(fields, (field) => [field.name, field.initial] as const));
