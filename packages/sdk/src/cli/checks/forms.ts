import type { ActionSpec } from "#app/specTypes";
import type { TreeNode } from "#testing/types";
import type { JsonSchema } from "./jsonSchema";
import type { CheckFinding, RenderedBlock } from "./types";
import { Array, Either, Match, Option, Predicate, pipe, Record, Schema } from "effect";
import { errorFinding, quoted, warningFinding } from "./findings";
import {
  convertSchema,
  nonNullVariant,
  propertiesOf,
  requiredOf,
  resolveSchema,
} from "./jsonSchema";
import { attrOf, nodesOf, stringAttr } from "./treeWalk";

const FIELD_NODES = ["uiTextInput", "uiDateTimePicker", "uiToggle", "uiSelect"];

const DATE_FORMATS = ["date-time", "date"];

const ActionAttrSchema = Schema.Struct({ ref: Schema.String });

const OptionValuesSchema = Schema.Array(Schema.Struct({ value: Schema.String }));

interface FieldContext {
  readonly rendered: RenderedBlock;
  readonly action: ActionSpec;
  readonly field: TreeNode;
  readonly name: string;
  readonly property: JsonSchema;
}

const actionOf = (rendered: RenderedBlock, form: TreeNode) =>
  pipe(
    attrOf(form, "action"),
    Option.flatMap(Schema.decodeUnknownOption(ActionAttrSchema)),
    Option.flatMap(({ ref }) => Option.fromNullable(rendered.actions[ref])),
    Option.flatMap(({ name }) =>
      Array.findFirst(Object.values(rendered.block.actions), (action) => action.name === name),
    ),
  );

const fieldLabel = ({ action, name, rendered }: FieldContext) =>
  `The "${name}" field of the form for action "${action.name}" in block "${rendered.block.type}"`;

const NON_TEXT_TYPES = ["number", "integer", "boolean"];

const DATE_SCHEMA_EXAMPLES: Readonly<Record<string, string>> = {
  date: 'z.iso.date() or ArkType "string.date.iso"',
  "date-time": 'z.iso.datetime() or ArkType "string.date.iso"',
};

const formatOf = (property: JsonSchema) =>
  Option.filter(Option.fromNullable(property.format), Predicate.isString);

interface FormatProblem {
  readonly problem: string;
  readonly hint: string;
}

const formatFinding = (context: FieldContext, { hint, problem }: FormatProblem) =>
  warningFinding({ code: "form-field-format", message: `${fieldLabel(context)} ${problem}`, hint });

const pickerFinding = (context: FieldContext) => {
  const format = formatOf(context.property);
  const mode = Option.getOrElse(stringAttr(context.field, "mode"), () => "datetime");
  const expected = mode === "date" ? "date" : "date-time";
  const accepted = Option.match(format, {
    onNone: () => "any text",
    onSome: (value) => `the "${value}" format`,
  });

  return Option.liftPredicate(
    formatFinding(context, {
      problem: `is a DateTimePicker, but its input schema accepts ${accepted}.`,
      hint: `Use a ${expected} string schema for it, such as ${DATE_SCHEMA_EXAMPLES[expected]}.`,
    }),
    () => !Option.contains(format, expected),
  );
};

const textInputFinding = (context: FieldContext) =>
  pipe(
    Option.filter(formatOf(context.property), (format) => DATE_FORMATS.includes(format)),
    Option.orElse(() =>
      Option.liftPredicate(String(context.property.type), (type) => NON_TEXT_TYPES.includes(type)),
    ),
    Option.map((expected) =>
      formatFinding(context, {
        problem: `is a TextInput, which sends text, but its input schema expects a ${expected} value.`,
        hint: "Use DateTimePicker for dates, Toggle for yes or no, and a string schema for text.",
      }),
    ),
  );

const toggleFinding = (context: FieldContext) =>
  Option.liftPredicate(
    formatFinding(context, {
      problem:
        "is a Toggle, which sends true or false, but its input schema doesn't accept a boolean.",
      hint: "Use a boolean schema for it.",
    }),
    () => context.property.type !== "boolean",
  );

const fieldFormatFinding = (context: FieldContext) =>
  Match.value(context.field.type).pipe(
    Match.when("uiDateTimePicker", () => pickerFinding(context)),
    Match.when("uiTextInput", () => textInputFinding(context)),
    Match.when("uiToggle", () => toggleFinding(context)),
    Match.orElse(() => Option.none<CheckFinding>()),
  );

const selectOptionFinding = (context: FieldContext) =>
  pipe(
    Option.liftPredicate(context.field, ({ type }) => type === "uiSelect"),
    Option.flatMap((field) =>
      Option.flatMap(attrOf(field, "options"), Schema.decodeUnknownOption(OptionValuesSchema)),
    ),
    Option.flatMap((options) =>
      Option.map(
        Schema.decodeUnknownOption(Schema.Array(Schema.Unknown))(context.property.enum),
        (allowed) => Array.filter(options, ({ value }) => !allowed.includes(value)),
      ),
    ),
    Option.filter(Array.isNonEmptyReadonlyArray),
    Option.map((outside) =>
      errorFinding({
        code: "form-field-option",
        message: `${fieldLabel(context)} offers ${quoted(Array.map(outside, ({ value }) => value))}, which its input schema doesn't allow.`,
        hint: "Make the Select options match the values the input schema accepts.",
      }),
    ),
  );

const formFindingsFor = (rendered: RenderedBlock, form: TreeNode) =>
  Option.match(actionOf(rendered, form), {
    onNone: () => [],
    onSome: (action) =>
      pipe(
        Option.fromNullable(action.input),
        Option.flatMap((schema) => Either.getRight(convertSchema(schema, "input"))),
        Option.match({
          onNone: () => [],
          onSome: (root) => {
            const properties = propertiesOf(root, root);
            const fields = Array.filter(nodesOf(form), ({ type }) => FIELD_NODES.includes(type));
            const named = Array.filterMap(fields, (field) =>
              Option.flatMap(stringAttr(field, "input"), (name) =>
                Option.map(
                  Record.get(properties, name),
                  (property): FieldContext => ({
                    rendered,
                    action,
                    field,
                    name,
                    property: nonNullVariant(root, resolveSchema(root, property)),
                  }),
                ),
              ),
            );
            const missing = Array.filter(
              requiredOf(root, root),
              (key) =>
                !(
                  Array.some(named, ({ name }) => name === key) ||
                  Option.exists(Record.get(properties, key), (property) => "default" in property)
                ),
            );

            return [
              ...Array.map(missing, (key) =>
                errorFinding({
                  code: "form-field-missing",
                  message: `The form for action "${action.name}" in block "${rendered.block.type}" has no field for the required input "${key}", so submitting it always fails.`,
                  hint: `Add a field for "${key}", or make it optional in the input schema.`,
                }),
              ),
              ...Array.filterMap(named, fieldFormatFinding),
              ...Array.filterMap(named, selectOptionFinding),
            ];
          },
        }),
      ),
  });

export const formFindings = (rendered: RenderedBlock) =>
  pipe(
    nodesOf(rendered.tree),
    Array.filter(({ type }) => type === "uiForm"),
    Array.flatMap((form) => formFindingsFor(rendered, form)),
  );
