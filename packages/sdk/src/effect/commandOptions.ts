import type { ChoiceOptions } from "#app/action";
import type { ChoiceInput } from "#app/actionTypes";
import { Array, Predicate, Record, Schema } from "effect";
import { choice as blockChoice } from "#app/action";
import {
  appObjectOption as appObjectMarks,
  circleOption,
  memberOption,
} from "#app/commandOptionShapes";

export interface CommandOptionHelperOptions {
  readonly description: string;
}

const MemberValueSchema = Schema.Struct({
  kind: Schema.Literal("member"),
  memberId: Schema.String,
  name: Schema.String,
});

const CircleValueSchema = Schema.Struct({
  kind: Schema.Literal("circle"),
  circleId: Schema.String,
  name: Schema.String,
});

const AppObjectValueSchema = Schema.Struct({
  kind: Schema.Literal("appObject"),
  id: Schema.String,
  title: Schema.String,
});

const pickerJson = (description: string, marks: Readonly<Record<string, string>>) => ({
  type: "object",
  description,
  ...marks,
});

export const memberValue = ({ description }: CommandOptionHelperOptions) =>
  MemberValueSchema.annotations({
    description,
    jsonSchema: pickerJson(description, memberOption),
  });

export const circleValue = ({ description }: CommandOptionHelperOptions) =>
  CircleValueSchema.annotations({
    description,
    jsonSchema: pickerJson(description, circleOption),
  });

export const appObjectValue = (kind: string, { description }: CommandOptionHelperOptions) =>
  AppObjectValueSchema.annotations({
    description,
    jsonSchema: pickerJson(description, appObjectMarks(kind)),
  });

export const choiceOption = <const L extends Readonly<Record<string, string>>>(
  labels: L,
  { description }: CommandOptionHelperOptions,
) =>
  Schema.declare(
    (value: unknown): value is Extract<keyof L, string> =>
      Predicate.isString(value) && Object.hasOwn(labels, value),
  ).annotations({
    description,
    message: () => `Expected one of ${Record.keys(labels).join(", ")}`,
    jsonSchema: {
      type: "string",
      description,
      oneOf: Array.map(Record.toEntries(labels), ([value, title]) => ({ const: value, title })),
    },
  });

const isValueList = (value: unknown): value is readonly [string, ...ReadonlyArray<string>] =>
  Predicate.isIterable(value);

export function choice<const V extends string>(
  values: readonly [V, ...ReadonlyArray<V>],
  options?: ChoiceOptions,
): ChoiceInput<V>;
export function choice<const L extends Readonly<Record<string, string>>>(
  labels: L,
  options: CommandOptionHelperOptions,
): Schema.Schema<Extract<keyof L, string>>;
export function choice(
  values: readonly [string, ...ReadonlyArray<string>] | Readonly<Record<string, string>>,
  options?: ChoiceOptions | CommandOptionHelperOptions,
): unknown {
  return isValueList(values)
    ? blockChoice(values, options as ChoiceOptions)
    : choiceOption(values, options as CommandOptionHelperOptions);
}

export { appObjectValue as appObject, circleValue as circle, memberValue as member };
