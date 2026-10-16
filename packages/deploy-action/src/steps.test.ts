import type { ReintersectCli } from "./services";
import type { ProjectSession } from "./types";
import { Path } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Exit, Layer, Redacted } from "effect";
import {
  CheckAbortedError,
  CheckFailedError,
  DeployRejectedError,
  PreviewOnlyDeployError,
  ReintersectCliFailedError,
  ReintersectCliOutputInvalidError,
} from "./errors";
import { checkApp, deployApp } from "./steps";
import { DEPLOY_TOKEN, deployedVersion, fakeCli, fakeToolkit, passingCli } from "./testFixtures";

const session: ProjectSession = {
  directory: "/workspace/apps/release-gate",
  appId: "app_1",
  baseUrl: "https://api.reintersect.com",
  deployToken: Redacted.make(DEPLOY_TOKEN),
};

const sessionEnv = {
  REINTERSECT_API_KEY: DEPLOY_TOKEN,
  REINTERSECT_APP_ID: "app_1",
  REINTERSECT_BASE_URL: "https://api.reintersect.com",
};

const stepLayer = (cliLayer: Layer.Layer<ReintersectCli>) => {
  const toolkit = fakeToolkit();

  return { toolkit, layer: Layer.mergeAll(cliLayer, toolkit.layer, Path.layer) };
};

describe("checkApp", () => {
  it.effect("annotates warnings on files relative to the repository and passes", () => {
    const cli = passingCli([
      {
        severity: "warning",
        code: "default-export",
        message: "Use export const app.",
        file: "src/app.ts",
        line: 4,
        column: 1,
      },
      { severity: "info", code: "lucide-sync", message: "Icon list is current." },
    ]);
    const { toolkit, layer } = stepLayer(cli.layer);

    return Effect.gen(function* () {
      yield* checkApp(session);

      expect(cli.runs).toEqual([
        { directory: session.directory, args: ["check", "--json"], env: sessionEnv },
      ]);
      expect(toolkit.record.annotations).toEqual([
        {
          level: "warning",
          message: "Use export const app.",
          annotation: {
            title: "default-export",
            file: "apps/release-gate/src/app.ts",
            startLine: 4,
            endLine: undefined,
            startColumn: 1,
            endColumn: undefined,
          },
        },
        {
          level: "notice",
          message: "Icon list is current.",
          annotation: {
            title: "lucide-sync",
            file: undefined,
            startLine: undefined,
            endLine: undefined,
            startColumn: undefined,
            endColumn: undefined,
          },
        },
      ]);
    }).pipe(Effect.provide(layer));
  });

  it.effect("fails the job when the check reports errors", () => {
    const cli = fakeCli(() => ({
      exitCode: 1,
      stdout: JSON.stringify({
        findings: [
          {
            severity: "error",
            code: "unregistered-block",
            message: "GoNoGo is rendered but never added with addBlock.",
            file: "src/blocks/gate.tsx",
            line: 12,
          },
          { severity: "warning", code: "default-export", message: "Use export const app." },
        ],
      }),
    }));
    const { toolkit, layer } = stepLayer(cli.layer);

    return Effect.gen(function* () {
      const exit = yield* checkApp(session).pipe(Effect.exit);

      expect(exit).toEqual(Exit.fail(new CheckFailedError({ errors: 1 })));
      expect(toolkit.record.annotations.map(({ level }) => level)).toEqual(["error", "warning"]);
      expect(toolkit.record.annotations[0]?.annotation?.file).toBe(
        "apps/release-gate/src/blocks/gate.tsx",
      );
    }).pipe(Effect.provide(layer));
  });

  it.effect("fails with the exit code when the check crashes without a report", () => {
    const cli = fakeCli(() => ({ exitCode: 1, stdout: "TypeError: boom" }));
    const { layer } = stepLayer(cli.layer);

    return Effect.gen(function* () {
      const exit = yield* checkApp(session).pipe(Effect.exit);

      expect(exit).toEqual(
        Exit.fail(new ReintersectCliFailedError({ command: "check", exitCode: 1 })),
      );
    }).pipe(Effect.provide(layer));
  });

  it.effect("fails with the CLI's own message when the check can't run", () => {
    const cli = fakeCli(() => ({
      exitCode: 1,
      stdout: JSON.stringify({
        error: {
          tag: "CliProjectNotFoundError",
          message: "There is no package.json in /workspace/apps/release-gate.",
        },
      }),
    }));
    const { toolkit, layer } = stepLayer(cli.layer);

    return Effect.gen(function* () {
      const exit = yield* checkApp(session).pipe(Effect.exit);

      expect(exit).toEqual(
        Exit.fail(
          new CheckAbortedError({
            tag: "CliProjectNotFoundError",
            detail: "There is no package.json in /workspace/apps/release-gate.",
          }),
        ),
      );
      expect(toolkit.record.annotations).toEqual([]);
    }).pipe(Effect.provide(layer));
  });

  it.effect("reports output it can't read when the check exits cleanly", () => {
    const cli = fakeCli(() => ({ exitCode: 0, stdout: "All good" }));
    const { layer } = stepLayer(cli.layer);

    return Effect.gen(function* () {
      const exit = yield* checkApp(session).pipe(Effect.exit);

      expect(exit).toEqual(Exit.fail(new ReintersectCliOutputInvalidError({ command: "check" })));
    }).pipe(Effect.provide(layer));
  });
});

describe("deployApp", () => {
  it.effect("deploys a preview with --preview and the deploy token in env", () => {
    const cli = passingCli();
    const { layer } = stepLayer(cli.layer);

    return Effect.gen(function* () {
      const version = yield* deployApp({ session, target: "preview" });

      expect(version.id).toBe("ver_9");
      expect(version.target).toBe("preview");
      expect(cli.runs).toEqual([
        { directory: session.directory, args: ["deploy", "--json", "--preview"], env: sessionEnv },
      ]);
    }).pipe(Effect.provide(layer));
  });

  it.effect("deploys production without --preview", () => {
    const cli = passingCli();
    const { layer } = stepLayer(cli.layer);

    return Effect.gen(function* () {
      const version = yield* deployApp({ session, target: "production" });

      expect(version.target).toBe("production");
      expect(cli.runs[0]?.args).toEqual(["deploy", "--json"]);
    }).pipe(Effect.provide(layer));
  });

  it.effect("maps a preview-only token refusal", () => {
    const cli = fakeCli(() => ({
      exitCode: 1,
      stdout: JSON.stringify({
        error: {
          tag: "ReintersectAppDeployTargetForbiddenError",
          message: "This deploy token can only change previews.",
        },
      }),
    }));
    const { layer } = stepLayer(cli.layer);

    return Effect.gen(function* () {
      const exit = yield* deployApp({ session, target: "production" }).pipe(Effect.exit);

      expect(exit).toEqual(Exit.fail(new PreviewOnlyDeployError()));
    }).pipe(Effect.provide(layer));
  });

  it.effect("passes other API rejections through", () => {
    const cli = fakeCli(() => ({
      exitCode: 1,
      stdout: JSON.stringify({
        error: {
          tag: "ReintersectAppManifestInvalidError",
          message: "API_KEY is required in production. (manifest.env.0)",
        },
      }),
    }));
    const { layer } = stepLayer(cli.layer);

    return Effect.gen(function* () {
      const exit = yield* deployApp({ session, target: "production" }).pipe(Effect.exit);

      expect(exit).toEqual(
        Exit.fail(
          new DeployRejectedError({
            tag: "ReintersectAppManifestInvalidError",
            detail: "API_KEY is required in production. (manifest.env.0)",
          }),
        ),
      );
    }).pipe(Effect.provide(layer));
  });

  it.effect("ignores fields it doesn't know in the deploy report", () => {
    const cli = fakeCli(() => ({
      exitCode: 0,
      stdout: JSON.stringify({ version: deployedVersion({ bundleSha: "abc", extra: true }) }),
    }));
    const { layer } = stepLayer(cli.layer);

    return Effect.gen(function* () {
      const version = yield* deployApp({ session, target: "preview" });

      expect(version.number).toBe(12);
    }).pipe(Effect.provide(layer));
  });
});
