import { m } from "@reintersect/copy/messages";
import { Array, Match, Option, Schema } from "effect";

const PathSchema = Schema.Array(Schema.Union(Schema.String, Schema.Number));

const PreviewFailureSchema = Schema.Union(
  Schema.TaggedStruct("IntegrationBlockPropsInvalidError", {
    issues: Schema.Array(Schema.Struct({ path: PathSchema, message: Schema.String })),
  }),
  Schema.TaggedStruct("IntegrationBlockRenderInvalidError", {
    path: PathSchema,
    message: Schema.String,
  }),
  Schema.TaggedStruct("IntegrationBlockInsertFailedError", {
    reason: Schema.Literal("unavailable", "failed"),
  }),
);

const FailureEnvelopeSchema = Schema.Struct({
  _tag: Schema.Literal("EffectQueryFailure"),
  failure: PreviewFailureSchema,
});

export interface PlaygroundIssue {
  readonly path: string;
  readonly message: string;
}

export type PlaygroundFailure =
  | { readonly _tag: "Props"; readonly issues: ReadonlyArray<PlaygroundIssue> }
  | { readonly _tag: "Render"; readonly issue: PlaygroundIssue }
  | { readonly _tag: "Offline" }
  | { readonly _tag: "Line"; readonly line: string };

const pathOf = (path: ReadonlyArray<string | number>) => Array.join(Array.map(path, String), ".");

const decodeEnvelope = Schema.decodeUnknownOption(FailureEnvelopeSchema);

export const playgroundFailureOf = (error: unknown): PlaygroundFailure =>
  Option.match(decodeEnvelope(error), {
    onNone: () => ({ _tag: "Line", line: m.apps_playground_render_failed() }),
    onSome: ({ failure }) =>
      Match.value(failure).pipe(
        Match.tagsExhaustive({
          IntegrationBlockPropsInvalidError: ({ issues }): PlaygroundFailure => ({
            _tag: "Props",
            issues: Array.map(issues, ({ path, message }) => ({ path: pathOf(path), message })),
          }),
          IntegrationBlockRenderInvalidError: ({ path, message }): PlaygroundFailure => ({
            _tag: "Render",
            issue: { path: pathOf(path), message },
          }),
          IntegrationBlockInsertFailedError: ({ reason }): PlaygroundFailure =>
            reason === "unavailable"
              ? { _tag: "Offline" }
              : { _tag: "Line", line: m.apps_playground_render_failed() },
        }),
      ),
  });
