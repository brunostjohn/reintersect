import type { JsonSchemaNode, JsonSchemaScope } from "./integrationJsonSchema";
import { Array, Either, Match, Option, Predicate, pipe, Record } from "effect";
import {
  isNullNode,
  jsonSchemaScopeOf,
  propertyNode,
  readableJsonSchema,
  resolveJsonSchema,
  typesOf,
} from "./integrationJsonSchema";

const MULTILINE_MIN_LENGTH = 200;

type ChoiceValue = string | number | boolean;

export interface PropsChoice {
  readonly id: string;
  readonly label: string;
  readonly value: ChoiceValue;
}

interface FieldBase {
  readonly key: string;
  readonly label: string;
  readonly description?: string;
  readonly required: boolean;
}

interface TextField extends FieldBase {
  readonly kind: "text";
  readonly multiline: boolean;
  readonly initial: string;
}

interface SecretField extends FieldBase {
  readonly kind: "secret";
  readonly saved: boolean;
}

interface NumberField extends FieldBase {
  readonly kind: "number";
  readonly integer: boolean;
  readonly initial: string;
}

interface BooleanField extends FieldBase {
  readonly kind: "boolean";
  readonly initial: boolean;
}

interface ChoiceField extends FieldBase {
  readonly kind: "choice";
  readonly choices: ReadonlyArray<PropsChoice>;
  readonly initial: string | undefined;
}

export type PropsField = TextField | SecretField | NumberField | BooleanField | ChoiceField;

export interface UnsupportedField extends FieldBase {
  readonly kind: "unsupported";
}

export interface PropsForm {
  readonly fields: ReadonlyArray<PropsField>;
  readonly unsupported: ReadonlyArray<UnsupportedField>;
  readonly readable: boolean;
  readonly supported: boolean;
  readonly needsInput: boolean;
}

export interface PropsFormOptions {
  readonly savedKeys?: ReadonlyArray<string>;
}

export type PropsValues = Readonly<Record<string, string | boolean>>;

export type PropsIssue = "required" | "number";

interface FieldSource {
  readonly scope: JsonSchemaScope;
  readonly savedKeys: ReadonlyArray<string>;
  readonly key: string;
  readonly value: unknown;
  readonly required: boolean;
}

interface TypedFieldOptions {
  readonly node: JsonSchemaNode;
  readonly base: FieldBase;
  readonly saved: boolean;
}

export const propsFieldId = (idPrefix: string, key: string) =>
  `${idPrefix}-${encodeURIComponent(key)}`;

const isChoiceValue = (value: unknown): value is ChoiceValue =>
  Predicate.isString(value) || Predicate.isNumber(value) || Predicate.isBoolean(value);

const isSecretNode = (node: JsonSchemaNode) =>
  node.writeOnly === true || node.format === "password";

const choiceOf = (value: ChoiceValue, label?: string): PropsChoice => ({
  id: JSON.stringify(value),
  label: label ?? String(value),
  value,
});

const listedChoices = (values: ReadonlyArray<unknown>) =>
  Array.map(Array.filter(values, isChoiceValue), (value) => choiceOf(value));

const constantChoices = (scope: JsonSchemaScope, node: JsonSchemaNode) =>
  pipe(
    Array.map(node.anyOf ?? node.oneOf ?? [], (branch) => resolveJsonSchema(scope, branch)),
    Array.filter((branch) => !isNullNode(branch)),
    Option.liftPredicate(Array.every((branch) => isChoiceValue(branch.const))),
    Option.map(
      Array.filterMap((branch) =>
        Option.map(Option.liftPredicate(branch.const, isChoiceValue), (value) =>
          choiceOf(value, branch.title),
        ),
      ),
    ),
  );

const choicesOf = (scope: JsonSchemaScope, node: JsonSchemaNode) =>
  pipe(
    Option.fromNullable(node.enum),
    Option.orElse(() => Option.map(Option.liftPredicate(node.const, isChoiceValue), Array.of)),
    Option.map(listedChoices),
    Option.orElse(() => constantChoices(scope, node)),
    Option.filter(Array.isNonEmptyReadonlyArray),
  );

const textInitial = (value: unknown) =>
  Predicate.isString(value) || Predicate.isNumber(value) ? String(value) : "";

const typedField = ({
  node,
  base,
  saved,
}: TypedFieldOptions): Either.Either<PropsField, UnsupportedField> => {
  const types = typesOf(node);
  const unsupported = Either.left<UnsupportedField>({ ...base, kind: "unsupported" });
  const secret = Either.right<PropsField>({ ...base, kind: "secret", saved });

  if (types.length > 1) return unsupported;

  return Match.value(types[0]).pipe(
    Match.when(Match.undefined, () => (isSecretNode(node) ? secret : unsupported)),
    Match.when("string", () =>
      isSecretNode(node)
        ? secret
        : Either.right<PropsField>({
            ...base,
            kind: "text",
            multiline: (node.maxLength ?? 0) > MULTILINE_MIN_LENGTH,
            initial: textInitial(node.default),
          }),
    ),
    Match.when(Match.is("number", "integer"), (type) =>
      Either.right<PropsField>({
        ...base,
        kind: "number",
        integer: type === "integer",
        initial: textInitial(node.default),
      }),
    ),
    Match.when("boolean", () =>
      Either.right<PropsField>({ ...base, kind: "boolean", initial: node.default === true }),
    ),
    Match.orElse(() => unsupported),
  );
};

const fieldOf = (source: FieldSource) => {
  const node = propertyNode(source.scope, source.value);
  const base: FieldBase = {
    key: source.key,
    label: node.title ?? source.key,
    description: node.description,
    required: source.required,
  };

  return Option.match(choicesOf(source.scope, node), {
    onNone: () => typedField({ node, base, saved: Array.contains(source.savedKeys, source.key) }),
    onSome: (choices) =>
      Either.right<PropsField>({
        ...base,
        kind: "choice",
        choices,
        initial: Option.getOrUndefined(
          Option.map(
            Array.findFirst(choices, (choice) => choice.value === node.default),
            (choice) => choice.id,
          ),
        ),
      }),
  });
};

const hasInitial = (field: PropsField) =>
  Match.value(field).pipe(
    Match.discriminatorsExhaustive("kind")({
      text: ({ initial }) => initial.trim() !== "",
      secret: ({ saved }) => saved,
      number: ({ initial }) => initial.trim() !== "",
      boolean: () => true,
      choice: ({ initial }) => initial !== undefined,
    }),
  );

const UNREADABLE_FORM: PropsForm = {
  fields: [],
  unsupported: [],
  readable: false,
  supported: false,
  needsInput: false,
};

export const propsFormOf = (schema: unknown, { savedKeys = [] }: PropsFormOptions = {}) =>
  Option.match(readableJsonSchema(schema), {
    onNone: () => UNREADABLE_FORM,
    onSome: (readable): PropsForm => {
      const scope = jsonSchemaScopeOf(readable);
      const root = resolveJsonSchema(scope, readable);
      const required = root.required ?? [];
      const [unsupported, fields] = Array.partitionMap(
        Record.toEntries(root.properties ?? {}),
        ([key, value]) =>
          fieldOf({ scope, savedKeys, key, value, required: Array.contains(required, key) }),
      );
      const fieldKeys = Array.map(fields, ({ key }) => key);

      return {
        fields,
        unsupported,
        readable: true,
        supported: Array.every(required, (key) => Array.contains(fieldKeys, key)),
        needsInput: Array.some(fields, (field) => field.required && !hasInitial(field)),
      };
    },
  });

const initialValueOf = (field: PropsField) =>
  Match.value(field).pipe(
    Match.discriminatorsExhaustive("kind")({
      text: ({ initial }) => Option.some<string | boolean>(initial),
      secret: () => Option.some<string | boolean>(""),
      number: ({ initial }) => Option.some<string | boolean>(initial),
      boolean: ({ initial }) => Option.some<string | boolean>(initial),
      choice: ({ initial }) => Option.fromNullable<string | boolean | undefined>(initial),
    }),
  );

export const initialPropsValues = (form: PropsForm): PropsValues =>
  Record.fromEntries(
    Array.filterMap(form.fields, (field) =>
      Option.map(initialValueOf(field), (value) => [field.key, value] as const),
    ),
  );

const textOf = (raw: string | boolean | undefined) => (Predicate.isString(raw) ? raw.trim() : "");

const absent = (field: FieldBase) =>
  field.required ? Either.left<PropsIssue>("required") : Either.right(Option.none<ChoiceValue>());

const valueOf = (field: PropsField, raw: string | boolean | undefined) =>
  Match.value(field).pipe(
    Match.discriminatorsExhaustive("kind")({
      text: () =>
        textOf(raw) === "" ? absent(field) : Either.right(Option.some<ChoiceValue>(textOf(raw))),
      secret: ({ saved }) => {
        if (textOf(raw) !== "") return Either.right(Option.some<ChoiceValue>(textOf(raw)));

        return saved ? Either.right(Option.none<ChoiceValue>()) : absent(field);
      },
      number: ({ integer }) => {
        const parsed = Number(textOf(raw));

        if (textOf(raw) === "") return absent(field);
        if (!Number.isFinite(parsed) || (integer && !Number.isInteger(parsed))) {
          return Either.left<PropsIssue>("number");
        }

        return Either.right(Option.some<ChoiceValue>(parsed));
      },
      boolean: () => Either.right(Option.some<ChoiceValue>(raw === true)),
      choice: ({ choices }) =>
        Option.match(
          Array.findFirst(choices, (choice) => choice.id === raw),
          {
            onNone: () => absent(field),
            onSome: (choice) => Either.right(Option.some<ChoiceValue>(choice.value)),
          },
        ),
    }),
  );

export const propsFromValues = (form: PropsForm, values: PropsValues) => {
  const checked = Array.map(
    form.fields,
    (field) => [field.key, valueOf(field, values[field.key])] as const,
  );
  const issues = [
    ...Array.filterMap(checked, ([key, result]) =>
      Option.map(Either.getLeft(result), (issue) => [key, issue] as const),
    ),
    ...Array.filterMap(form.unsupported, (field) =>
      Option.map(Either.getLeft(absent(field)), (issue) => [field.key, issue] as const),
    ),
  ];

  if (Array.isNonEmptyReadonlyArray(issues)) return Either.left(Record.fromEntries(issues));

  return Either.right(
    Record.fromEntries(
      Array.filterMap(checked, ([key, result]) =>
        Option.map(Option.flatten(Either.getRight(result)), (value) => [key, value] as const),
      ),
    ),
  );
};
