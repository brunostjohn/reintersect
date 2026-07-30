import type { Argument } from "retoolrpc";
import { Array, Effect, type JSONSchema, Match, pipe } from "effect";
import { RetoolRegisterError } from "#exports/errors/index";

const extractRequiredAndOptionalFields = Effect.fn("extractRequiredAndOptionalFields")(function* (
  schema: JSONSchema.JsonSchema7Object,
) {
  const { required, properties } = schema;
  const optional = Object.keys(properties ?? {}).filter((field) => !required?.includes(field));

  const requiredFields = required?.map((field) => properties?.[field]);
  yield* Effect.logDebug(`Required fields: ${JSON.stringify(requiredFields, null, 2)}`);

  const optionalFields = optional.map((field) => properties?.[field]);
  yield* Effect.logDebug(`Optional fields: ${JSON.stringify(optionalFields, null, 2)}`);

  return { requiredFields, optionalFields };
});

const normaliseType = (type: "string" | "number" | "boolean" | "integer") => {
  if (type === "integer") {
    return "number";
  }
  return type;
};

const turnFieldsIntoArguments = Effect.fn("turnFieldsIntoArguments")(function* (
  fields: JSONSchema.JsonSchema7[],
  required: boolean,
) {
  const args = pipe(
    fields,
    Array.filter((field) => "type" in field),
    Array.map((field) =>
      pipe(
        field,
        Match.value,
        // check if its a record
        Match.when(
          {
            type: "object",
            title: Match.string,
            description: Match.string,
            patternProperties: (patternProperties) =>
              patternProperties !== undefined &&
              "" in patternProperties &&
              "type" in patternProperties[""] &&
              Match.value(patternProperties[""]).pipe(
                Match.when(
                  { type: Match.is("boolean", "number", "string", "integer") },
                  ({ type }) =>
                    type === "boolean" ||
                    type === "number" ||
                    type === "string" ||
                    type === "integer",
                ),
                Match.orElse(() => false),
              ),
          },
          ({ title, description }) => [title, { type: "dict", description, required }] as const,
        ),
        // any other object is assumed to be a json
        Match.when(
          { type: "object", title: Match.string, description: Match.string },
          ({ title, description }) => [title, { type: "json", description, required }] as const,
        ),
        // match arrays
        Match.when(
          {
            type: "array",
            title: Match.string,
            description: Match.string,
            items: { type: Match.is("boolean", "number", "string", "integer") },
          },
          ({ title, description, items }) =>
            [
              title,
              { type: normaliseType(items.type), description, required, array: true },
            ] as const,
        ),
        Match.when(
          {
            type: Match.is("boolean", "number", "string", "integer"),
            title: Match.string,
            description: Match.string,
          },
          ({ type, title, description }) =>
            [title, { type: normaliseType(type), description, required }] as const,
        ),
        Match.orElse(() => null),
      ),
    ),
    Array.filter((field) => field !== null),
  ) satisfies (readonly [string, Argument])[];

  return yield* Effect.succeed(args);
});

export const processSchema = Effect.fn("processSchema")(function* (
  schema: JSONSchema.JsonSchema7Object,
) {
  if (!schema.type || schema.type !== "object") {
    return yield* Effect.fail(
      new RetoolRegisterError({ originalError: new Error("Schema must be an object") }),
    );
  }

  const { requiredFields, optionalFields } = yield* extractRequiredAndOptionalFields(schema);

  const requiredArgs = yield* turnFieldsIntoArguments(requiredFields, true);
  const optionalArgs = yield* turnFieldsIntoArguments(optionalFields, false);

  const argumentsArray = [...requiredArgs, ...optionalArgs];

  return yield* Effect.succeed(Object.fromEntries(argumentsArray) as Record<string, Argument>);
});
