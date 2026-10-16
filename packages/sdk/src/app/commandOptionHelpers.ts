import type { ChoiceOptions } from "./action";
import type { ChoiceInput } from "./actionTypes";
import type { ReintersectSchema } from "./schemaTypes";
import { Option, Predicate } from "effect";
import { type CommandOptionHelperOptions, choiceOption } from "#effect/commandOptions";
import { decodingSchema } from "#effect/schema";
import { choice as blockChoice } from "./action";
import { appObjectOption, circleOption, memberOption } from "./commandOptionShapes";

export type { CommandOptionHelperOptions };

type OptionMarks = Readonly<Record<string, string>>;

const MARKING_METHODS: Readonly<Record<string, string>> = { zod: "meta", arktype: "configure" };

const marked = <S extends ReintersectSchema>(schema: S, marks: OptionMarks): S => {
  const { vendor } = schema["~standard"];
  const mark = Option.flatMap(Option.fromNullable(MARKING_METHODS[vendor]), (name) => {
    const method: unknown = Reflect.get(schema, name);

    return Option.liftPredicate(method, Predicate.isFunction);
  });

  return Option.match(mark, {
    onNone: () => {
      throw new TypeError(
        `member(), circle() and appObject() mark ArkType and Zod schemas. For a ${vendor} schema, add memberOption, circleOption or appObjectOption(kind) as metadata, such as v.metadata(memberOption).`,
      );
    },
    onSome: (method) => Reflect.apply(method, schema, [marks]) as S,
  });
};

export const optional = <I, O>(
  schema: ReintersectSchema<I, O>,
): ReintersectSchema<I | undefined, O | undefined> => ({
  "~standard": {
    ...schema["~standard"],
    validate: (value) =>
      value === undefined ? { value: undefined } : schema["~standard"].validate(value),
  },
});

export const member = <S extends ReintersectSchema>(schema: S) => marked(schema, memberOption);

export const circle = <S extends ReintersectSchema>(schema: S) => marked(schema, circleOption);

export const appObject = <S extends ReintersectSchema>(kind: string, schema: S) =>
  marked(schema, appObjectOption(kind));

const isValueList = (value: unknown): value is readonly [string, ...ReadonlyArray<string>] =>
  Predicate.isIterable(value);

export function choice<const V extends string>(
  values: readonly [V, ...ReadonlyArray<V>],
  options?: ChoiceOptions,
): ChoiceInput<V>;
export function choice<const L extends Readonly<Record<string, string>>>(
  labels: L,
  options: CommandOptionHelperOptions,
): ReintersectSchema<Extract<keyof L, string>>;
export function choice(
  values: readonly [string, ...ReadonlyArray<string>] | Readonly<Record<string, string>>,
  options?: ChoiceOptions | CommandOptionHelperOptions,
): unknown {
  return isValueList(values)
    ? blockChoice(values, options as ChoiceOptions)
    : decodingSchema(choiceOption(values, options as CommandOptionHelperOptions));
}
