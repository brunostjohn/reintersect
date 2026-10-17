import type { VercelSandboxInstance } from "@reintersect/effect/services";
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import {
  assertNoSecretFiles,
  assertNoSecretPaths,
  secretLookingPath,
} from "./codingWorkspaceStaging";

const sandboxListing = (untracked: string, scanned = "") => {
  const commands: Array<string> = [];
  const sandbox = {
    executeCommand: ({ command }: { readonly command: string }) =>
      Effect.sync(() => {
        commands.push(command);
        const stdout = command.includes("xargs -0 -r grep") ? scanned : untracked;

        return { commandId: "command", exitCode: 0, output: stdout, stderr: "", stdout };
      }),
  } as unknown as VercelSandboxInstance;

  return { sandbox, commands };
};

describe("secretLookingPath", () => {
  it("flags environment files, env dumps, and private keys", () => {
    for (const path of [
      ".env",
      "apps/web/.env.local",
      ".env.production",
      ".gh_env",
      "prod.env",
      "certs/server.pem",
      "deploy/signing.key",
      "id_rsa",
      "keys/id_ed25519.pub",
      ".dev.vars",
      "apps/worker/.dev.vars.production",
    ]) {
      expect(secretLookingPath(path)).toBe(true);
    }
  });

  it("lets examples and ordinary files through", () => {
    for (const path of [
      ".env.example",
      "apps/web/.env.sample",
      "src/environment.ts",
      "docs/keys.md",
      "README.md",
      "src/env/index.ts",
      ".dev.vars.example",
    ]) {
      expect(secretLookingPath(path)).toBe(false);
    }
  });
});

describe("assertNoSecretFiles", () => {
  it.effect("passes when there are no new files and never scans", () => {
    const { sandbox, commands } = sandboxListing("");

    return Effect.gen(function* () {
      yield* assertNoSecretFiles({ sandbox, localPath: "/repo" });

      expect(commands).toHaveLength(1);
    });
  });

  it.effect("scans new files with the repository's token patterns", () => {
    const { sandbox, commands } = sandboxListing("src/new.ts\u0000", "");

    return Effect.gen(function* () {
      yield* assertNoSecretFiles({ sandbox, localPath: "/repo" });

      expect(commands[1]).toContain("grep -lIP");
      expect(commands[1]).toContain("github_pat_");
      expect(commands[1]).toContain("PRIVATE KEY");
    });
  });

  it.effect("names every flagged file in one actionable error", () => {
    const { sandbox } = sandboxListing(
      ".gh_env\u0000notes.txt\u0000src/new.ts\u0000",
      "notes.txt\n",
    );

    return Effect.gen(function* () {
      const error = yield* assertNoSecretFiles({ sandbox, localPath: "/repo" }).pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "CodingActionableError",
        code: "SECRET_FILES",
        path: ".gh_env",
        message: expect.stringContaining(".gh_env, notes.txt"),
        suggestedRecovery: expect.stringContaining(".gitignore"),
      });
    });
  });
});

describe("assertNoSecretPaths", () => {
  it.effect("lets ordinary and example files through", () =>
    assertNoSecretPaths(["src/a.ts", ".env.example", "README.md"]),
  );

  it.effect("refuses a push that adds a secret-looking file and names it", () =>
    Effect.gen(function* () {
      const error = yield* assertNoSecretPaths([
        "src/a.ts",
        "deploy/prod.env",
        "deploy/prod.env",
      ]).pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "CodingActionableError",
        code: "SECRET_FILES",
        path: "deploy/prod.env",
        message:
          "Nothing was pushed, because commits on this branch add files that look like they hold secrets: deploy/prod.env.",
        suggestedRecovery: expect.stringContaining("branch history"),
      });
    }),
  );
});
