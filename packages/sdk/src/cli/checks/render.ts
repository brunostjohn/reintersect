import type { AppSpec, BlockSpec } from "#app/specTypes";
import type { DeliveryAnswer } from "./delivery";
import type { CheckFinding, RenderCase, RenderedBlock, RenderOutcome, SampleMode } from "./types";
import { Array, Effect, Either, Match, Option, pipe, Record } from "effect";
import { isSecretSpec } from "#app/needs";
import { deliverRender } from "./delivery";
import { errorFinding, infoFinding, warningFinding } from "./findings";
import { canonicalJson, convertSchema } from "./jsonSchema";
import { sampleOf } from "./sample";
import { checkValue } from "./validate";

const SAMPLE_MODES: ReadonlyArray<SampleMode> = ["minimal", "full"];

const ENVIRONMENT_FAILURES = ["invalid_env", "invalid_config", "configuration"];

const MODE_LABEL: Record<SampleMode, string> = {
  minimal: "only its required props",
  full: "every prop filled in",
};

const PLACEHOLDER_SECRET = "reintersect-check-placeholder";

interface SampleOptions {
  readonly schema: BlockSpec["props"];
  readonly mode: SampleMode;
  readonly target: "props" | "state";
}

interface Delivered {
  readonly block: BlockSpec;
  readonly renderCase: RenderCase;
  readonly answer: DeliveryAnswer;
}

const validSample = ({ mode, schema, target }: SampleOptions) =>
  pipe(
    Either.getRight(convertSchema(schema, "input")),
    Option.flatMap((root) => sampleOf(root, mode)),
    Option.match({
      onNone: () => Effect.succeed(Option.none<unknown>()),
      onSome: (value) =>
        Effect.map(checkValue({ schema, value, target }), (result) =>
          Option.as(Either.getRight(result), value),
        ),
    }),
  );

const casesFor = Effect.fn("cli.check.renderCases")(function* (block: BlockSpec) {
  const cases = yield* Effect.forEach(SAMPLE_MODES, (mode) =>
    Effect.gen(function* () {
      const props = yield* validSample({ schema: block.props, mode, target: "props" });
      const state =
        mode === "full"
          ? yield* validSample({ schema: block.state, mode, target: "state" })
          : Option.none();

      return Option.map(
        props,
        (value): RenderCase => ({
          mode,
          props: value,
          state: Option.getOrElse(state, () => block.initialState),
        }),
      );
    }),
  );

  return Array.dedupeWith(
    Array.getSomes(cases),
    (left, right) =>
      canonicalJson([left.props, left.state]) === canonicalJson([right.props, right.state]),
  );
});

const placeholderEnv = (spec: AppSpec, devVars: Readonly<Record<string, string>>) =>
  Record.filterMap(spec.options.env, (envSpec, key) =>
    Match.value(envSpec).pipe(
      Match.when(
        () => key in devVars,
        () => Option.none(),
      ),
      Match.when(isSecretSpec, () => Option.some(PLACEHOLDER_SECRET)),
      Match.orElse((schema) =>
        pipe(
          Either.getRight(convertSchema(schema, "input")),
          Option.flatMap((root) => sampleOf(root, "minimal")),
          Option.map(String),
        ),
      ),
    ),
  );

const installConfigOf = (spec: AppSpec) =>
  pipe(
    Option.fromNullable(spec.options.installConfig),
    Option.flatMap((schema) => Either.getRight(convertSchema(schema, "input"))),
    Option.flatMap((root) => sampleOf(root, "full")),
  );

const failureFinding = ({ answer, block, renderCase }: Delivered) =>
  Match.value(answer).pipe(
    Match.tag("Rendered", () => Option.none<CheckFinding>()),
    Match.tag("TimedOut", () =>
      Option.some(
        warningFinding({
          code: "block-render-slow",
          message: `Block "${block.type}" took longer than 5 seconds to render with ${MODE_LABEL[renderCase.mode]}.`,
          hint: "Reintersect gives renders 5 seconds. Load slow data in actions and keep it in state.",
        }),
      ),
    ),
    Match.tag("Failed", ({ error, logged }) =>
      Match.value(error.code).pipe(
        Match.when("invalid_state", () => Option.none<CheckFinding>()),
        Match.when(
          (code) => ENVIRONMENT_FAILURES.includes(code),
          () =>
            Option.some(
              warningFinding({
                code: "block-render-skipped",
                message: `Couldn't render block "${block.type}": ${error.message}`,
                hint: "Add the variables your app reads to .dev.vars so reintersect check can render it.",
              }),
            ),
        ),
        Match.orElse(() =>
          Option.some(
            errorFinding({
              code: "block-render-failed",
              message: `Block "${block.type}" failed to render with ${MODE_LABEL[renderCase.mode]}: ${Array.join([error.message, ...(error.issues ?? []), ...logged], " ")}`,
              hint: "Reintersect renders blocks with any props and state their schemas allow. Make the view handle each of them.",
            }),
          ),
        ),
      ),
    ),
    Match.exhaustive,
  );

const renderedBlock = ({ answer, block, renderCase }: Delivered) =>
  answer._tag === "Rendered"
    ? Option.some<RenderedBlock>({ block, mode: renderCase.mode, ...answer.answer })
    : Option.none();

export const renderBlocks = Effect.fn("cli.check.render")(function* (
  spec: AppSpec,
  devVars: Readonly<Record<string, string>>,
) {
  const env = { ...placeholderEnv(spec, devVars), ...devVars };
  const config = installConfigOf(spec);

  const outcomes = yield* Effect.forEach(spec.blocks, (block) =>
    Effect.gen(function* () {
      const cases = yield* casesFor(block);
      const answers = yield* Effect.forEach(cases, (renderCase) =>
        Effect.map(
          deliverRender({ spec, block, renderCase, env, config }),
          (answer): Delivered => ({ block, renderCase, answer }),
        ),
      );
      const unsampled = Array.isEmptyReadonlyArray(cases)
        ? [
            infoFinding({
              code: "block-props-unsampled",
              message: `Couldn't build sample props for block "${block.type}" from its schema, so it wasn't rendered.`,
              hint: "Cover the view with a test from @reintersect/sdk/testing.",
            }),
          ]
        : [];

      return {
        findings: [...unsampled, ...Array.filterMap(answers, failureFinding)],
        rendered: Array.filterMap(answers, renderedBlock),
      };
    }),
  );

  return {
    findings: Array.flatMap(outcomes, ({ findings }) => findings),
    rendered: Array.flatMap(outcomes, ({ rendered }) => rendered),
  } satisfies RenderOutcome;
});
