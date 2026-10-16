import { Array, Option, pipe, Record } from "effect";

export interface UnconvertibleSchema {
  readonly label: string;
  readonly vendor: string;
  readonly detail: string;
}

interface VendorGuide {
  readonly schema: string;
  readonly hint: string;
}

const EFFECT_FIELD_PATH = /at path: \[([^\]]*)\]/u;

const QUOTES = /["']/gu;

const VENDOR_GUIDES: Readonly<Record<string, VendorGuide>> = {
  zod: {
    schema: "a Zod schema",
    hint: "Zod can't describe z.custom() or values JSON can't hold, such as z.date(). Use a built-in type or check, such as z.url().",
  },
  arktype: {
    schema: "an ArkType schema",
    hint: "ArkType can't describe predicates or morphs, such as string.url, .narrow() or string.date.parse, without a fallback. Add one with scope({}, { toJsonSchema: { fallback: (context) => context.base } }), or check a URL with a regex such as type(/^https:\\/\\//).",
  },
  valibot: {
    schema: "a Valibot schema",
    hint: "Valibot can't describe v.check() or v.custom(). Use a built-in action instead, such as v.url().",
  },
  effect: {
    schema: "an Effect schema",
    hint: 'Give the schema a jsonSchema annotation, such as .annotations({ jsonSchema: { type: "string", format: "uri" } }). For a value that can be missing, use Schema.optional in a struct instead of Schema.Undefined.',
  },
};

const fieldOf = (detail: string) =>
  pipe(
    Option.fromNullable(EFFECT_FIELD_PATH.exec(detail)?.[1]),
    Option.map((path) => Array.join(path.replace(QUOTES, "").split(/\s*,\s*/u), ".")),
    Option.filter((path) => path !== ""),
  );

export const unconvertibleSchema = ({ label, vendor, detail }: UnconvertibleSchema) =>
  Option.match(Record.get(VENDOR_GUIDES, vendor), {
    onNone: () => ({
      message: `${label} can't be converted to JSON Schema: ${detail}`,
      hint: "Reintersect validates and builds forms from JSON Schema. Replace checks your schema library can't describe, such as custom predicates or parsing morphs.",
    }),
    onSome: ({ schema, hint }) => ({
      message: Option.match(fieldOf(detail), {
        onNone: () => `${label} uses ${schema} that JSON Schema can't describe.`,
        onSome: (field) =>
          `${label} uses ${schema} for "${field}" that JSON Schema can't describe.`,
      }),
      hint: `Reintersect builds forms and validates from JSON Schema. ${hint}`,
    }),
  });
