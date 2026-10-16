import type { ImportAliases } from "./bundler";
import { Effect, Layer, Option } from "effect";
import { REINTERSECT_APP_RUNTIME_ROOT } from "#app/paths";
import { bundlerWithAliases } from "./bundler";
import { checkReport } from "./checkReport";
import { CliCredentials } from "./credentials";
import { CliEnvironment } from "./environment";
import { NodePlatformLive } from "./nodePlatform";
import { resolveProject } from "./project";

export interface CheckProjectOptions {
  readonly root: string;
  readonly alias?: ImportAliases;
}

const offlineEnvironment = (root: string) =>
  Layer.succeed(CliEnvironment, {
    cwd: root,
    configHome: root,
    baseUrl: Option.none(),
    apiKey: Option.none(),
    appId: Option.none(),
    runtimeRoot: Option.none(),
    ci: true,
    noColor: true,
  });

export const checkProject = ({ root, alias = {} }: CheckProjectOptions) =>
  Effect.gen(function* () {
    const project = yield* resolveProject(Option.none());

    return yield* checkReport({
      project,
      runtimeRoot: REINTERSECT_APP_RUNTIME_ROOT,
      appId: Option.none(),
    });
  }).pipe(
    Effect.provide(
      Layer.merge(bundlerWithAliases(alias), CliCredentials.Default).pipe(
        Layer.provideMerge(Layer.merge(offlineEnvironment(root), NodePlatformLive)),
      ),
    ),
  );
