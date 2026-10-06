import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

test("PR logins reject failed or empty tokens before publishing them", () => {
  const workflow = readFileSync(new URL("../workflows/pr.yml", import.meta.url), "utf8");
  const logins = [
    ...workflow.matchAll(/ {10}token=\$\(pnpm infisical login[^\n]+\n[^\n]+\n[^\n]+/g),
  ];
  assert.equal(logins.length, 6);
  const directory = mkdtempSync(join(tmpdir(), "infisical-login-"));
  const envFile = join(directory, "env");

  try {
    for (const [login] of logins) {
      const exportsToken = login.includes("export INFISICAL_TOKEN=");
      for (const [stub, expectedStatus, expectedEnv] of [
        ["return 1", 1, ""],
        ["return 0", 1, ""],
        ["echo fixture-token", 0, "INFISICAL_TOKEN=fixture-token\n"],
      ]) {
        writeFileSync(envFile, "");
        const result = spawnSync(
          "bash",
          ["-e", "-c", `pnpm() { ${stub}; };\n${login}\nprintf '%s' "$INFISICAL_TOKEN"`],
          {
            env: { ...process.env, GITHUB_ENV: envFile, INFISICAL_TOKEN: "" },
            encoding: "utf8",
          },
        );
        assert.equal(result.status, expectedStatus, result.stderr);
        assert.equal(readFileSync(envFile, "utf8"), exportsToken ? "" : expectedEnv);
        assert.equal(result.stdout, exportsToken && expectedStatus === 0 ? "fixture-token" : "");
      }
    }
  } finally {
    rmSync(directory, { recursive: true });
  }
});
