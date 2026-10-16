import type {
  PropsField,
  PropsForm,
  PropsValues,
} from "$lib/components/editor/adapters/integrationPropsForm";
import type { PlaygroundIssue } from "./playgroundFailures";
import { Array, Either, Match, Option, Predicate, Record } from "effect";

export type PlaygroundPropsObject = Record.ReadonlyRecord<string, unknown>;

interface PropsWithValuesOptions {
  readonly form: PropsForm;
  readonly values: PropsValues;
  readonly base: PlaygroundPropsObject;
}

export const formExpresses = (form: PropsForm) => form.readable && form.unsupported.length === 0;

const textOf = (raw: unknown) => Option.liftPredicate(raw, Predicate.isString);

const filled = (raw: string | boolean | undefined) =>
  Option.filter(
    Option.map(textOf(raw), (text) => text.trim()),
    (text) => text !== "",
  );

const fieldValueOf = (field: PropsField, raw: unknown) =>
  Match.value(field).pipe(
    Match.discriminatorsExhaustive("kind")({
      text: () => textOf(raw),
      secret: () => textOf(raw),
      number: () =>
        Option.map(
          Option.liftPredicate(
            raw,
            (value) => Predicate.isNumber(value) || Predicate.isString(value),
          ),
          String,
        ),
      boolean: () => Option.liftPredicate(raw, Predicate.isBoolean),
      choice: ({ choices }) =>
        Option.map(
          Array.findFirst(choices, (choice) => choice.value === raw),
          (choice) => choice.id,
        ),
    }),
  );

export const valuesFromProps = (form: PropsForm, props: PlaygroundPropsObject): PropsValues =>
  Record.fromEntries(
    Array.filterMap(form.fields, (field) =>
      Option.map(
        Option.flatMap(Record.get(props, field.key), (raw) => fieldValueOf(field, raw)),
        (value): readonly [string, string | boolean] => [field.key, value],
      ),
    ),
  );

const numberOf = (text: string): unknown => (Number.isFinite(Number(text)) ? Number(text) : text);

const propOf = (field: PropsField, raw: string | boolean | undefined) =>
  Match.value(field).pipe(
    Match.discriminatorsExhaustive("kind")({
      text: () => Option.map(filled(raw), (text): unknown => text),
      secret: () => Option.map(filled(raw), (text): unknown => text),
      number: () => Option.map(filled(raw), numberOf),
      boolean: () => Option.some<unknown>(raw === true),
      choice: ({ choices }) =>
        Option.map(
          Array.findFirst(choices, (choice) => choice.id === raw),
          (choice): unknown => choice.value,
        ),
    }),
  );

export const propsWithValues = ({ form, values, base }: PropsWithValuesOptions) =>
  Array.reduce(
    form.fields,
    base,
    (props, field): PlaygroundPropsObject =>
      Option.match(propOf(field, values[field.key]), {
        onNone: () => Record.remove(props, field.key),
        onSome: (value) => ({ ...props, [field.key]: value }),
      }),
  );

const fieldOfIssue = (form: PropsForm, issue: PlaygroundIssue) =>
  Array.findFirst(form.fields, (field) => issue.path.split(".")[0] === field.key);

export const attachIssues = (form: PropsForm, issues: ReadonlyArray<PlaygroundIssue>) => {
  const [loose, attached] = Array.partitionMap(issues, (issue) =>
    Option.match(fieldOfIssue(form, issue), {
      onNone: () => Either.left(issue),
      onSome: (field) => Either.right([field.key, issue.message] as const),
    }),
  );

  return {
    fields: Record.fromEntries(Array.dedupeWith(attached, ([left], [right]) => left === right)),
    loose,
  };
};
