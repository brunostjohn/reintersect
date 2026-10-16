import type { ManifestCommandOption } from "./commandTypes";
import { Array, Option, pipe, Schema } from "effect";
import { assertName } from "./names";

export const OPTION_MARKER = "x-reintersect-option";

export const OBJECT_KIND_MARKER = "x-reintersect-object-kind";

export const memberOption = { [OPTION_MARKER]: "member" } as const;

export const circleOption = { [OPTION_MARKER]: "circle" } as const;

export const appObjectOption = (kind: string) =>
  ({ [OPTION_MARKER]: "appObject", [OBJECT_KIND_MARKER]: kind }) as const;

const DescribedSchema = Schema.Struct({ description: Schema.optional(Schema.String) });

const MarkedSchema = Schema.Struct({
  [OPTION_MARKER]: Schema.Literal("member", "circle", "appObject"),
  [OBJECT_KIND_MARKER]: Schema.optional(Schema.String),
  type: Schema.optional(Schema.Unknown),
});

const ChoiceMemberSchema = Schema.Union(
  Schema.Struct({ const: Schema.String, title: Schema.optional(Schema.String) }),
  Schema.Struct({ enum: Schema.Tuple(Schema.String), title: Schema.optional(Schema.String) }),
);

const ChoiceUnionSchema = Schema.Union(
  Schema.Struct({ oneOf: Schema.NonEmptyArray(ChoiceMemberSchema) }),
  Schema.Struct({ anyOf: Schema.NonEmptyArray(ChoiceMemberSchema) }),
);

const EnumSchema = Schema.Struct({ enum: Schema.NonEmptyArray(Schema.String) });

const ScalarSchema = Schema.Struct({
  type: Schema.Literal("string", "number", "integer", "boolean"),
});

type OptionShape = Pick<ManifestCommandOption, "type" | "choices" | "objectKind">;

interface FieldShape {
  readonly shape: OptionShape;
  readonly deliversId: boolean;
}

const humanize = (value: string) =>
  pipe(
    value.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/[-_\s]+/g, " "),
    (words) => `${words.charAt(0).toUpperCase()}${words.slice(1).toLowerCase()}`,
  );

const choiceOf = (members: ReadonlyArray<typeof ChoiceMemberSchema.Type>): FieldShape => ({
  shape: {
    type: "choice",
    choices: Array.map(members, (member) => {
      const value = "const" in member ? member.const : member.enum[0];

      return { value, label: member.title ?? humanize(value) };
    }),
  },
  deliversId: false,
});

const fieldShapeOf = (json: unknown) =>
  Option.firstSomeOf<FieldShape>([
    Option.map(Schema.decodeUnknownOption(MarkedSchema)(json), (marked) => ({
      shape: {
        type: marked[OPTION_MARKER],
        ...(marked[OBJECT_KIND_MARKER] === undefined
          ? {}
          : { objectKind: marked[OBJECT_KIND_MARKER] }),
      },
      deliversId: marked.type === "string",
    })),
    Option.map(Schema.decodeUnknownOption(ChoiceUnionSchema)(json), (union) =>
      choiceOf("oneOf" in union ? union.oneOf : union.anyOf),
    ),
    Option.map(Schema.decodeUnknownOption(EnumSchema)(json), (values) =>
      choiceOf(Array.map(values.enum, (value) => ({ const: value }))),
    ),
    Option.map(Schema.decodeUnknownOption(ScalarSchema)(json), ({ type }) => ({
      shape: { type },
      deliversId: false,
    })),
  ]);

export interface FieldOptions {
  readonly label: string;
  readonly name: string;
  readonly json: unknown;
  readonly required: boolean;
}

export const optionField = ({ json, label, name, required }: FieldOptions) => {
  const where = `${label} option "${assertName("option name", name)}"`;
  const { deliversId, shape } = Option.getOrThrowWith(
    fieldShapeOf(json),
    () =>
      new TypeError(
        `${where} must be a string, number, integer, boolean, a union of string literals, or a member, circle or app object; nested objects, arrays and other unions can't be options.`,
      ),
  );
  const description = Option.getOrThrowWith(
    Option.flatMap(Schema.decodeUnknownOption(DescribedSchema)(json), (described) =>
      Option.fromNullable(described.description),
    ),
    () => new TypeError(`${where} needs a description.`),
  );

  if (shape.type === "appObject" && shape.objectKind === undefined)
    throw new TypeError(`${where} must name the reference kind it picks.`);
  return {
    option: { name, description, required, ...shape } satisfies ManifestCommandOption,
    deliversId,
  };
};
