import { FileSystem } from "@effect/platform";
import { BunContext } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Exit } from "effect";
import { e2eBuildMode, runE2eFrontendBuild } from "#e2e-build";
import { runCommand } from "#process";

const fixture = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;

  const cwd = yield* fs.makeTempDirectoryScoped();
  yield* fs.makeDirectory(`${cwd}/bin`);
  yield* fs.writeFileString(
    `${cwd}/bin/pnpm`,
    '#!/bin/sh\n[ "$FAIL_BUILD" != "1" ] || exit 1\nmkdir -p apps/dashboard/build apps/dashboard/.svelte-kit/output/client apps/dashboard/.svelte-kit/output/server\nprintf shell > apps/dashboard/build/index.html\nprintf client > apps/dashboard/.svelte-kit/output/client/index.js\nprintf server > apps/dashboard/.svelte-kit/output/server/index.js\nprintf built >> builds\n',
  );
  yield* fs.chmod(`${cwd}/bin/pnpm`, 0o755);
  yield* runCommand({ command: "git", args: ["init", "--quiet"], cwd });
  yield* runCommand({
    command: "git",
    args: [
      "-c",
      "user.name=Test",
      "-c",
      "user.email=test@example.com",
      "commit",
      "--allow-empty",
      "-qm",
      "fixture",
    ],
    cwd,
  });
  const environment = {
    PATH: `${cwd}/bin:/usr/bin:/bin`,
    GITHUB_ACTIONS: "1",
    GITHUB_RUN_ID: "123",
    GITHUB_RUN_ATTEMPT: "1",
    VITE_STACK_BACKEND_URL: "http://127.0.0.1:3000",
    PUBLIC_EXAMPLE: "public-config",
  };
  const runtime = { cwd, stateDirectory: cwd, pid: process.pid, environment };
  const run = (mode: string, overrides: Record<string, string | undefined> = {}) => {
    const inputs = { ...environment, ...overrides, STACK_E2E_BUILD_MODE: mode };
    return runE2eFrontendBuild({
      runtime: { ...runtime, environment: inputs },
      app: "dashboard",
      args: ["build"],
      environment: inputs,
    });
  };
  return { fs, cwd, runtime, run, metadata: `${cwd}/apps/dashboard/.svelte-kit/e2e-build.json` };
});

describe("dashboard E2E build artifacts", () => {
  it.scoped("reuses a matching artifact without rebuilding and stores only a hash", () =>
    Effect.gen(function* () {
      const { fs, cwd, run, metadata } = yield* fixture;
      yield* run("prepare");
      yield* run("reuse", { GITHUB_RUN_ATTEMPT: "2" });
      expect(yield* fs.readFileString(`${cwd}/builds`)).toBe("built");
      expect(JSON.parse(yield* fs.readFileString(metadata))).toEqual({
        fingerprint: expect.stringMatching(/^[a-f0-9]{64}$/),
      });
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.scoped("rejects missing, corrupt or incompatible artifacts", () =>
    Effect.gen(function* () {
      const { fs, cwd, run, metadata } = yield* fixture;
      expect(Exit.isFailure(yield* run("reuse").pipe(Effect.exit))).toBe(true);
      yield* run("prepare");
      for (const overrides of [
        { VITE_STACK_BACKEND_URL: "http://127.0.0.1:4000" },
        { GITHUB_RUN_ID: "456" },
        { PUBLIC_EXAMPLE: "changed" },
      ]) {
        expect(Exit.isFailure(yield* run("reuse", overrides).pipe(Effect.exit))).toBe(true);
      }
      yield* fs.writeFileString(metadata, "not-json");
      expect(Exit.isFailure(yield* run("reuse").pipe(Effect.exit))).toBe(true);
      yield* run("prepare");
      yield* fs.remove(`${cwd}/apps/dashboard/build/index.html`);
      expect(Exit.isFailure(yield* run("reuse").pipe(Effect.exit))).toBe(true);
      yield* run("prepare");
      yield* runCommand({
        command: "git",
        args: [
          "-c",
          "user.name=Test",
          "-c",
          "user.email=test@example.com",
          "commit",
          "--allow-empty",
          "-qm",
          "next",
        ],
        cwd,
      });
      expect(Exit.isFailure(yield* run("reuse").pipe(Effect.exit))).toBe(true);
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.scoped("failed preparation removes prior readiness and default runs still build", () =>
    Effect.gen(function* () {
      const { fs, cwd, run, metadata } = yield* fixture;
      yield* run("prepare");
      expect(Exit.isFailure(yield* run("prepare", { FAIL_BUILD: "1" }).pipe(Effect.exit))).toBe(
        true,
      );
      expect(yield* fs.exists(metadata)).toBe(false);
      expect(Exit.isFailure(yield* run("reuse").pipe(Effect.exit))).toBe(true);
      yield* run("build");
      expect(yield* fs.readFileString(`${cwd}/builds`)).toBe("builtbuilt");
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.scoped("restricts artifacts to dashboard workflow runs and defaults to building", () =>
    Effect.gen(function* () {
      const { runtime } = yield* fixture;
      expect(yield* e2eBuildMode({ ...runtime, environment: {} }, "shared")).toBe("build");
      for (const environment of [
        { STACK_E2E_BUILD_MODE: "unknown" },
        { STACK_E2E_BUILD_MODE: "reuse" },
        { ...runtime.environment, STACK_E2E_BUILD_MODE: "reuse", GITHUB_RUN_ID: "" },
      ]) {
        expect(
          Exit.isFailure(
            yield* e2eBuildMode({ ...runtime, environment }, "dashboard").pipe(Effect.exit),
          ),
        ).toBe(true);
      }
      expect(
        Exit.isFailure(
          yield* e2eBuildMode(
            {
              ...runtime,
              environment: { ...runtime.environment, STACK_E2E_BUILD_MODE: "prepare" },
            },
            "shared",
          ).pipe(Effect.exit),
        ),
      ).toBe(true);
    }).pipe(Effect.provide(BunContext.layer)),
  );
});
