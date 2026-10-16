import type { McpInputRequestedOutput } from "@reintersect/background-jobs/ai/integrations";
import type { PropsForm, PropsValues } from "$lib/components/editor/adapters/integrationPropsForm";
import { m } from "@reintersect/copy/messages";
import { isSensitiveInputField } from "@reintersect/effect/services/mcpInputFields";
import { Array, Either, Match, Option, pipe, Record, Schema } from "effect";
import {
  initialPropsValues,
  propsFormOf,
  propsFromValues,
} from "$lib/components/editor/adapters/integrationPropsForm";

const ELICITATION_METHOD = "elicitation/create";

type InputRequest = McpInputRequestedOutput["requests"][number];

export type McpInputAnswerValue = string | number | boolean;

export type McpInputAnswers = Readonly<
  Record<string, Readonly<Record<string, McpInputAnswerValue>>>
>;

export type McpInputIssues = Readonly<Record<string, Readonly<Record<string, string>>>>;

export interface McpInputSection {
  readonly key: string;
  readonly message?: string;
  readonly form: PropsForm;
}

const RequestedFieldsSchema = Schema.Struct({
  properties: Schema.optional(Schema.Record({ key: Schema.String, value: Schema.Unknown })),
});

const asksForSecrets = (request: InputRequest) =>
  Option.exists(
    Schema.decodeUnknownOption(RequestedFieldsSchema)(request.requestedSchema),
    ({ properties = {} }) =>
      Array.some(Record.toEntries(properties), ([name, field]) =>
        isSensitiveInputField(name, field),
      ),
  );

const answerable = (request: InputRequest, form: PropsForm) =>
  request.method === ELICITATION_METHOD && form.supported && !asksForSecrets(request);

export const inputSectionsOf = (request: McpInputRequestedOutput) => {
  const sections = Array.map(request.requests, (entry) => ({
    entry,
    form: propsFormOf(entry.requestedSchema ?? { type: "object", properties: {} }),
  }));

  return Array.every(sections, ({ entry, form }) => answerable(entry, form))
    ? Option.some(
        Array.map(
          sections,
          ({ entry, form }): McpInputSection => ({
            key: entry.key,
            ...(entry.message === undefined ? {} : { message: entry.message }),
            form,
          }),
        ),
      )
    : Option.none();
};

export const initialInputValues = (sections: ReadonlyArray<McpInputSection>) =>
  Record.fromEntries(Array.map(sections, ({ key, form }) => [key, initialPropsValues(form)]));

const issueLine = (problem: string) =>
  Match.value(problem).pipe(
    Match.whenOr("required", "missing", () => m.integration_blocks_props_required()),
    Match.when("number", () => m.integration_blocks_props_number()),
    Match.orElse(() => m.agent_approvals_input_field_invalid()),
  );

export const inputAnswersOf = (
  sections: ReadonlyArray<McpInputSection>,
  values: Readonly<Record<string, PropsValues>>,
): Either.Either<McpInputAnswers, McpInputIssues> => {
  const checked = Array.map(
    sections,
    ({ key, form }) => [key, propsFromValues(form, values[key] ?? {})] as const,
  );
  const issues = Array.filterMap(checked, ([key, result]) =>
    Option.map(
      Either.getLeft(result),
      (problems) => [key, Record.map(problems, issueLine)] as const,
    ),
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

const InvalidAnswers = Schema.Struct({
  _tag: Schema.Literal("AgentToolInputInvalidError"),
  issues: Schema.Array(
    Schema.Struct({ key: Schema.String, field: Schema.String, problem: Schema.String }),
  ),
});

export const serverInputIssuesOf = (failure: unknown) =>
  Option.map(
    Schema.decodeUnknownOption(InvalidAnswers)(failure),
    ({ issues }): McpInputIssues =>
      pipe(
        issues,
        Array.filter(({ field }) => field.length > 0),
        Array.groupBy(({ key }) => key),
        Record.map((entries) =>
          Record.fromEntries(
            Array.map(entries, ({ field, problem }) => [field, issueLine(problem)]),
          ),
        ),
      ),
  );
