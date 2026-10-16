import type { CreateFlags, PackageManagerChoice, Stack } from "./types";
import { FileSystem, Path } from "@effect/platform";
import { Array, Effect, Match, Option } from "effect";
import { Prompter } from "#ui/output";
import {
  DEFAULT_SCHEMA,
  DEFAULT_TEMPLATE,
  PACKAGE_MANAGER_CHOICES,
  SCHEMA_CHOICES,
  TEMPLATE_CHOICES,
} from "./choices";
import {
  CreateDirectoryNotEmptyError,
  type CreatePromptCancelledError,
  CreateSchemaNotApplicableError,
} from "./errors";
import { DEFAULT_PROJECT_NAME, projectNameOf } from "./names";
import { choosePackageManager } from "./packageManager";

export interface ResolveOptions {
  readonly flags: CreateFlags;
  readonly interactive: boolean;
  readonly cwd: string;
  readonly detected: PackageManagerChoice;
}

const IGNORED_ENTRIES = [".git", ".DS_Store"];

const checkTarget = Effect.fn("create.checkTarget")(function* (input: string, cwd: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const directory = path.resolve(cwd, input);
  const name = yield* projectNameOf(path.basename(directory));
  const entries = yield* fs.readDirectory(directory).pipe(Effect.orElseSucceed(() => []));

  if (Array.some(entries, (entry) => !IGNORED_ENTRIES.includes(entry))) {
    return yield* new CreateDirectoryNotEmptyError({ directory });
  }
  return { directory, name };
});

type Target = Effect.Effect.Success<ReturnType<typeof checkTarget>>;

const askTarget = (
  cwd: string,
  error: Option.Option<string>,
): Effect.Effect<
  Target,
  CreatePromptCancelledError,
  Prompter | FileSystem.FileSystem | Path.Path
> =>
  Effect.gen(function* () {
    const prompter = yield* Prompter;

    const input = yield* prompter.text({
      message: "What's your app called?",
      placeholder: DEFAULT_PROJECT_NAME,
      error,
    });

    return yield* checkTarget(input, cwd).pipe(
      Effect.catchTags({
        CreateNameInvalidError: ({ reason }) => askTarget(cwd, Option.some(reason)),
        CreateDirectoryNotEmptyError: () =>
          askTarget(cwd, Option.some(`The folder ${input} isn't empty. Pick another name.`)),
      }),
    );
  });

export const resolveAnswers = Effect.fn("create.resolveAnswers")(function* (
  options: ResolveOptions,
) {
  const prompter = yield* Prompter;

  const { cwd, detected, flags, interactive } = options;
  const ask = <A, E>(flag: Option.Option<A>, fallback: A, prompt: () => Effect.Effect<A, E>) =>
    Option.match(flag, {
      onSome: Effect.succeed,
      onNone: () => (interactive ? prompt() : Effect.succeed(fallback)),
    });

  const target = yield* Option.match(flags.directory, {
    onSome: (input) => checkTarget(input, cwd),
    onNone: () =>
      interactive ? askTarget(cwd, Option.none()) : checkTarget(DEFAULT_PROJECT_NAME, cwd),
  });
  const template = yield* ask(flags.template, DEFAULT_TEMPLATE, () =>
    prompter.select({
      message: "How should your app run?",
      choices: TEMPLATE_CHOICES,
      initial: DEFAULT_TEMPLATE,
    }),
  );
  const stack = yield* Match.value(template).pipe(
    Match.when("effect", () =>
      Option.match(flags.schema, {
        onNone: () => Effect.succeed<Stack>({ template: "effect" }),
        onSome: (schema) => Effect.fail(new CreateSchemaNotApplicableError({ schema })),
      }),
    ),
    Match.orElse((promiseTemplate) =>
      ask(flags.schema, DEFAULT_SCHEMA, () =>
        prompter.select({
          message: "Which schema library?",
          choices: SCHEMA_CHOICES,
          initial: DEFAULT_SCHEMA,
        }),
      ).pipe(Effect.map((schema): Stack => ({ template: promiseTemplate, schema }))),
    ),
  );
  const packageManager = yield* ask(flags.packageManager, detected.name, () =>
    prompter.select({
      message: "Which package manager?",
      choices: PACKAGE_MANAGER_CHOICES,
      initial: detected.name,
    }),
  );

  return { ...target, stack, packageManager: choosePackageManager(detected, packageManager) };
});
