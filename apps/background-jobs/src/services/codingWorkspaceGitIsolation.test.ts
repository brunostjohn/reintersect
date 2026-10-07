import { Command, FileSystem } from "@effect/platform";
import { BunContext } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { Array, Effect, Record } from "effect";
import {
  basicAuthorizationHeader,
  isolatedGitEnvironment,
  repositoryGitUrl,
} from "./codingWorkspaceGitIsolation";

const URL = repositoryGitUrl("acme/widget");
const HEADER = basicAuthorizationHeader("ghs_read_token");
const LEAKING_HOOK = (target: string) => `#!/bin/sh\nenv >> '${target}'\n`;

const configured = (environment: Readonly<Record<string, string>>) =>
  Array.makeBy(Number(environment.GIT_CONFIG_COUNT), (index) => [
    environment[`GIT_CONFIG_KEY_${index}`],
    environment[`GIT_CONFIG_VALUE_${index}`],
  ]);

describe("isolatedGitEnvironment", () => {
  it("scopes the credential to the repository URL and switches off what the repository could run", () => {
    const environment = isolatedGitEnvironment({ url: URL, header: HEADER });
    const settings = configured(environment);

    expect(environment).toMatchObject({
      PATH: "/usr/sbin:/usr/bin:/sbin:/bin",
      GIT_CONFIG_GLOBAL: "/dev/null",
      GIT_TERMINAL_PROMPT: "0",
      GIT_ALLOW_PROTOCOL: "https",
    });
    expect(settings).toEqual(
      expect.arrayContaining([
        ["core.hooksPath", "/dev/null"],
        ["core.fsmonitor", "false"],
        ["core.askPass", ""],
        ["credential.helper", ""],
        [`http.${URL}.proxy`, ""],
        [`http.${URL}.curloptResolve`, ""],
        [`http.${URL}.sslVerify`, "true"],
      ]),
    );
    expect(settings.filter(([key]) => key?.endsWith("extraheader"))).toStrictEqual([
      [`http.${URL}.extraheader`, ""],
      [`http.${URL}.extraheader`, HEADER],
    ]);
  });

  it("adds extra settings after the isolation", () => {
    const settings = configured(
      isolatedGitEnvironment({
        url: URL,
        header: HEADER,
        settings: [[`http.${URL}.lowSpeedTime`, "20"]],
      }),
    );

    expect(settings.at(-1)).toStrictEqual([`http.${URL}.lowSpeedTime`, "20"]);
  });
});

describe("hooks under the isolated environment", () => {
  it.scoped("never run, so a hook the repository sets can't read the credential", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;

      const root = yield* fileSystem.makeTempDirectoryScoped();
      const repository = `${root}/repository`;
      const hooks = `${root}/hooks`;
      const leaked = `${root}/leaked`;
      const git = (environment: Readonly<Record<string, string>>, ...args: Array<string>) =>
        Command.exitCode(
          Command.make("git", ...args).pipe(
            Command.workingDirectory(repository),
            Command.env(environment),
          ),
        );

      yield* fileSystem.makeDirectory(repository);
      yield* fileSystem.makeDirectory(hooks);
      yield* git({}, "init", "-q");
      yield* git(
        {},
        "-c",
        "user.name=Ada",
        "-c",
        "user.email=ada@example.com",
        "commit",
        "-q",
        "--allow-empty",
        "-m",
        "base",
      );
      yield* Effect.forEach(
        ["post-checkout", "reference-transaction"],
        (hook) =>
          fileSystem
            .writeFileString(`${hooks}/${hook}`, LEAKING_HOOK(leaked))
            .pipe(Effect.zipRight(fileSystem.chmod(`${hooks}/${hook}`, 0o755))),
        { discard: true },
      );
      yield* git({}, "config", "core.hooksPath", hooks);

      yield* git({}, "checkout", "-q", "-B", "control");
      const controlLeaked = yield* fileSystem.exists(leaked);
      yield* fileSystem.remove(leaked);

      const isolated = Record.remove(isolatedGitEnvironment({ url: URL, header: HEADER }), "PATH");
      const updated = yield* git(isolated, "update-ref", "refs/heads/isolated", "HEAD");
      const checkedOut = yield* git(isolated, "checkout", "-q", "-B", "isolated");

      expect(controlLeaked).toBe(true);
      expect([updated, checkedOut]).toStrictEqual([0, 0]);
      expect(yield* fileSystem.exists(leaked)).toBe(false);
    }).pipe(Effect.provide(BunContext.layer)),
  );
});
