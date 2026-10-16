import type {
  McpInputAnswers,
  McpInputChoiceValue,
  McpInputField,
  McpInputFieldValues,
  McpInputIssues,
  McpInputNumberField,
  McpInputSection,
  McpInputValues,
} from "./types";
import { m } from "@reintersect/copy/messages";
import { Array, Either, Match, Option, Predicate, pipe, Record, Schema } from "effect";

type FieldIssue = "required" | "number";

const InvalidAnswers = Schema.TaggedStruct("AgentToolInputInvalidError", {
  issues: Schema.Array(
    Schema.Struct({ key: Schema.String, field: Schema.String, problem: Schema.String }),
  ),
});

const initialValueOf = (field: McpInputField) =>
  Match.value(field).pipe(
    Match.discriminatorsExhaustive("kind")({
      text: ({ initial }) => Option.some<string | boolean>(initial),
      number: ({ initial }) => Option.some<string | boolean>(initial),
      boolean: ({ initial }) => Option.some<string | boolean>(initial),
      choice: ({ initial }) => Option.fromNullable<string | boolean | undefined>(initial),
    }),
  );

export const initialInputValues = (sections: readonly McpInputSection[]) =>
  Record.fromEntries(
    Array.map(sections, ({ key, fields }) => [
      key,
      Record.fromEntries(
        Array.filterMap(fields, (field) =>
          Option.map(initialValueOf(field), (value) => [field.key, value] as const),
        ),
      ),
    ]),
  );

const textOf = (raw: string | boolean | undefined) => (Predicate.isString(raw) ? raw.trim() : "");

const absent = (field: McpInputField) =>
  field.required
    ? Either.left<FieldIssue>("required")
    : Either.right(Option.none<McpInputChoiceValue>());

const numberOf = (field: McpInputNumberField, text: string) => {
  const parsed = Number(text);

  if (text === "") return absent(field);
  if (!Number.isFinite(parsed) || (field.integer && !Number.isInteger(parsed)))
    return Either.left<FieldIssue>("number");

  return Either.right(Option.some<McpInputChoiceValue>(parsed));
};

const valueOf = (field: McpInputField, raw: string | boolean | undefined) =>
  Match.value(field).pipe(
    Match.discriminatorsExhaustive("kind")({
      text: () =>
        textOf(raw) === ""
          ? absent(field)
          : Either.right(Option.some<McpInputChoiceValue>(textOf(raw))),
      number: (number) => numberOf(number, textOf(raw)),
      boolean: () => Either.right(Option.some<McpInputChoiceValue>(raw === true)),
      choice: ({ choices }) =>
        Option.match(
          Array.findFirst(choices, (choice) => choice.id === raw),
          {
            onNone: () => absent(field),
            onSome: (choice) => Either.right(Option.some<McpInputChoiceValue>(choice.value)),
          },
        ),
    }),
  );

const issueLine = (problem: string) =>
  Match.value(problem).pipe(
    Match.whenOr("required", "missing", () => m.integration_blocks_props_required()),
    Match.when("number", () => m.integration_blocks_props_number()),
    Match.orElse(() => m.agent_approvals_input_field_invalid()),
  );

const sectionAnswersOf = (fields: readonly McpInputField[], values: McpInputFieldValues) => {
  const checked = Array.map(
    fields,
    (field) => [field.key, valueOf(field, values[field.key])] as const,
  );
  const issues = Array.filterMap(checked, ([key, result]) =>
    Option.map(Either.getLeft(result), (issue) => [key, issueLine(issue)] as const),
  );

  if (Array.isNonEmptyReadonlyArray(issues)) return Either.left(Record.fromEntries(issues));

  return Either.right(
    Record.fromEntries(
      Array.filterMap(checked, ([key, result]) =>
        Option.map(Option.flatten(Either.getRight(result)), (value) => [key, value] as const),
      ),
    ),
  );
};

export const inputAnswersOf = (
  sections: readonly McpInputSection[],
  values: McpInputValues,
): Either.Either<McpInputAnswers, McpInputIssues> => {
  const checked = Array.map(
    sections,
    ({ key, fields }) => [key, sectionAnswersOf(fields, values[key] ?? {})] as const,
  );
  const issues = Array.filterMap(checked, ([key, result]) =>
    Option.map(Either.getLeft(result), (problems) => [key, problems] as const),
  );

  if (Array.isNonEmptyReadonlyArray(issues)) return Either.left(Record.fromEntries(issues));

  return Either.right(
    Record.fromEntries(
      Array.filterMap(checked, ([key, result]) =>
        Option.map(Either.getRight(result), (answers) => [key, answers] as const),
      ),
    ),
  );
};

export const serverInputIssuesOf = (failure: unknown) =>
  Option.map(Schema.decodeUnknownOption(InvalidAnswers)(failure), ({ issues }) =>
    pipe(
      Array.filter(issues, ({ field }) => field.length > 0),
      Array.groupBy(({ key }) => key),
      Record.map((entries) =>
        Record.fromEntries(
          Array.map(entries, ({ field, problem }) => [field, issueLine(problem)] as const),
        ),
      ),
    ),
  );
