import { Effect, Option } from "effect";
import { withAppOutputOnStderr } from "#cli/ui/output";
import { requestedOrigin, runtimeRootFor } from "./auth";
import { checkReport } from "./checkReport";
import { CliEnvironment } from "./environment";
import { resolveProject } from "./project";

export interface CheckOptions {
  readonly entry: Option.Option<string>;
  readonly app: Option.Option<string>;
}

export const check = Effect.fn("cli.check")(function* (options: CheckOptions) {
  const environment = yield* CliEnvironment;

  const project = yield* resolveProject(options.entry);
  const runtimeRoot = yield* runtimeRootFor(yield* requestedOrigin);

  return yield* checkReport({
    project,
    runtimeRoot,
    appId: Option.orElse(options.app, () => environment.appId),
  }).pipe(withAppOutputOnStderr);
});
