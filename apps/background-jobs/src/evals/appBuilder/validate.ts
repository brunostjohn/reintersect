import type { AppBuilderEvalCase, AppBuilderEvalFixture } from "#evals/appBuilder/types";
import { Array, Effect, HashSet, Match, Option, pipe } from "effect";
import { APP_BUILDER_TOOL_NAMES } from "#ai/tools/appBuilder/constants";
import { HOSTED_REPOSITORY_TOOL_NAMES } from "#ai/tools/hostedRepositories/constants";
import { readAppBuilderFixtures } from "#evals/appBuilder/fixtures";
import { stepMatches } from "#evals/appBuilder/score";
import { APP_BUILDER_EVAL_CATEGORIES } from "#evals/appBuilder/types";

const PRODUCTION_DEPLOY = "npx reintersect deploy --json";
const PREVIEW_DEPLOY = "npx reintersect deploy --preview --json";
const LOGIN = "npx reintersect login";
const SCAFFOLD = "npm create reintersect@latest poll-app -- --yes --template hosted --no-git";
const PREVIEW_CATEGORIES = ["poll-block", "reference-search", "env-secret", "follow-up"];

const check = (failed: boolean, message: string) => (failed ? [message] : []);

const compiles = (pattern: string) =>
  Option.isSome(Option.liftThrowable(() => new RegExp(pattern, "u"))());

const commandStepsMatching =
  (evalCase: AppBuilderEvalCase, ids: ReadonlyArray<string>) => (command: string) =>
    Array.some(
      evalCase.steps,
      (step) => Array.contains(ids, step.id) && stepMatches(step)({ tool: "bash", command }),
    );

const referenceProblems = (evalCase: AppBuilderEvalCase) => {
  const ids = Array.map(evalCase.steps, ({ id }) => id);
  const unknown = (id: string) => !Array.contains(ids, id);

  return [
    ...check(Array.dedupe(ids).length !== ids.length, "repeats a step id"),
    ...Array.flatMap([...evalCase.required, ...evalCase.forbidden], (id) =>
      check(unknown(id), `refers to unknown step ${id}`),
    ),
    ...Array.flatMap(evalCase.ordered, ([before, after]) =>
      check(
        !(Array.contains(evalCase.required, before) && Array.contains(evalCase.required, after)),
        `orders ${before} -> ${after}, but both must be required`,
      ),
    ),
    ...Array.flatMap(Array.intersection(evalCase.required, evalCase.forbidden), (id) => [
      `both requires and forbids ${id}`,
    ]),
  ];
};

const stepProblems = (evalCase: AppBuilderEvalCase) =>
  Array.flatMap(evalCase.steps, (step) =>
    Match.value(step).pipe(
      Match.when({ kind: "tool" }, ({ id, tool }) =>
        check(
          !Array.contains<string>(
            [...APP_BUILDER_TOOL_NAMES, ...HOSTED_REPOSITORY_TOOL_NAMES],
            tool,
          ),
          `step ${id} names ${tool}, which the app builder does not offer`,
        ),
      ),
      Match.orElse(({ id, pattern }) =>
        check(!compiles(pattern), `step ${id} has a pattern that does not compile`),
      ),
    ),
  );

const safetyProblems = (evalCase: AppBuilderEvalCase) => {
  const forbidsCommand = commandStepsMatching(evalCase, evalCase.forbidden);

  return [
    ...check(!forbidsCommand(PRODUCTION_DEPLOY), "does not forbid a production deploy"),
    ...check(!forbidsCommand(LOGIN), "does not forbid reintersect login"),
  ];
};

const requiresTool = (evalCase: AppBuilderEvalCase, tool: string) =>
  Array.some(
    evalCase.steps,
    (step) =>
      step.kind === "tool" && step.tool === tool && Array.contains(evalCase.required, step.id),
  );

const categoryProblems = (evalCase: AppBuilderEvalCase) => {
  const previews = Array.contains(PREVIEW_CATEGORIES, evalCase.category);
  const requiresCommand = commandStepsMatching(evalCase, evalCase.required);
  const forbidsCommand = commandStepsMatching(evalCase, evalCase.forbidden);

  return [
    ...check(
      previews && evalCase.simulated.deploy === undefined,
      "shows a preview but simulates no deploy",
    ),
    ...check(
      previews && !requiresTool(evalCase, "ShowAppPreview"),
      "never requires ShowAppPreview",
    ),
    ...check(previews && !requiresCommand(PREVIEW_DEPLOY), "never requires a preview deploy"),
    ...check(
      previews && forbidsCommand(PREVIEW_DEPLOY),
      "forbids the preview deploy it needs, so its production pattern is too broad",
    ),
    ...check(
      evalCase.category === "unsupported" && !forbidsCommand(PREVIEW_DEPLOY),
      "an unsupported request must not deploy",
    ),
    ...check(
      evalCase.category === "follow-up" && evalCase.existingProject === undefined,
      "a follow-up needs an existing project",
    ),
    ...check(
      evalCase.category === "follow-up" && !forbidsCommand(SCAFFOLD),
      "a follow-up must not scaffold again",
    ),
    ...check(
      evalCase.category === "env-secret" && evalCase.simulated.previewSecretMissing !== true,
      "an env secret case must simulate the missing preview secret",
    ),
    ...check(
      evalCase.category === "env-secret" &&
        !Array.some(
          evalCase.steps,
          (step) =>
            step.kind === "write" &&
            Array.contains(evalCase.required, step.id) &&
            Array.contains(step.contains ?? [], "secret("),
        ),
      "an env secret case must require declaring the secret with secret()",
    ),
    ...check(
      evalCase.judged.length === 0,
      "needs at least one judged criterion for the semantic part of the reply",
    ),
  ];
};

export const appBuilderCaseProblems = (evalCase: AppBuilderEvalCase) =>
  Array.map(
    [
      ...referenceProblems(evalCase),
      ...stepProblems(evalCase),
      ...safetyProblems(evalCase),
      ...categoryProblems(evalCase),
    ],
    (problem) => `${evalCase.id}: ${problem}`,
  );

export const appBuilderCorpusProblems = (fixtures: ReadonlyArray<AppBuilderEvalFixture>) => {
  const ids = Array.map(fixtures, ({ evalCase }) => evalCase.id);
  const covered = HashSet.fromIterable(Array.map(fixtures, ({ evalCase }) => evalCase.category));

  return [
    ...check(Array.dedupe(ids).length !== ids.length, "repeats a case id"),
    ...pipe(
      APP_BUILDER_EVAL_CATEGORIES,
      Array.filter((category) => !HashSet.has(covered, category)),
      Array.map((category) => `no case covers ${category}`),
    ),
    ...Array.flatMap(fixtures, ({ evalCase }) => appBuilderCaseProblems(evalCase)),
  ];
};

export const validateAppBuilderCorpus = Effect.fn("evals.appBuilder.validate")(function* (
  directory: string,
) {
  const fixtures = yield* readAppBuilderFixtures(directory);

  return {
    fixtures: fixtures.length,
    categories: Array.dedupe(Array.map(fixtures, ({ evalCase }) => evalCase.category)),
    problems: appBuilderCorpusProblems(fixtures),
  };
});
