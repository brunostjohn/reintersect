import type { VercelSandboxInstance } from "@reintersect/effect/services";
import { posix } from "node:path";
import { PRIVATE_KEY_HEADER, redactSecrets, SECRET_TOKEN } from "@reintersect/effect/utils";
import { Array, Effect } from "effect";
import { CodingActionableError, CodingEnvironmentUnavailableError } from "#ai/tools/coding/errors";
import { shellQuote } from "./codingWorkspaceHelpers";

const LISTED_FILE_LIMIT = 20;
const ENVIRONMENT_EXAMPLES = new Set([".env.example", ".env.sample", ".dev.vars.example"]);
const WORKER_VARIABLES = ".dev.vars";
const SSH_PRIVATE_KEY = /^id_(?:rsa|dsa|ecdsa|ed25519)/u;
const SECRET_EXTENSIONS = [".pem", ".key", ".env", "_env"];

const UNTRACKED_FILES = "git ls-files --others --exclude-standard -z";

const TOKEN_SCAN = `${UNTRACKED_FILES} | xargs -0 -r grep -lIP -e ${shellQuote(SECRET_TOKEN.source)} -e ${shellQuote(PRIVATE_KEY_HEADER.source)} -- 2>/dev/null; true`;

export const secretLookingPath = (path: string) => {
  const name = posix.basename(path);

  if (ENVIRONMENT_EXAMPLES.has(name)) return false;
  if (name === ".env" || name.startsWith(".env.")) return true;
  if (name === WORKER_VARIABLES || name.startsWith(`${WORKER_VARIABLES}.`)) return true;
  if (SSH_PRIVATE_KEY.test(name)) return true;

  return Array.some(SECRET_EXTENSIONS, (extension) => name.endsWith(extension));
};

const listed = (output: string, separator: string) =>
  output
    .split(separator)
    .map((line) => line.trim())
    .filter(Boolean);

interface SecretFilesErrorOptions {
  readonly flagged: Array.NonEmptyReadonlyArray<string>;
  readonly refusal: string;
  readonly suggestedRecovery: string;
}

const secretFilesError = ({ flagged, refusal, suggestedRecovery }: SecretFilesErrorOptions) => {
  const shown = Array.take(flagged, LISTED_FILE_LIMIT).join(", ");
  const hidden = flagged.length - LISTED_FILE_LIMIT;

  return new CodingActionableError({
    code: "SECRET_FILES",
    path: redactSecrets(Array.headNonEmpty(flagged)),
    message: `${refusal}: ${redactSecrets(shown)}${hidden > 0 ? ` and ${hidden} more` : ""}.`,
    suggestedRecovery,
  });
};

interface AssertNoSecretFilesOptions {
  readonly sandbox: VercelSandboxInstance;
  readonly localPath: string;
}

export const assertNoSecretFiles = Effect.fn("codingWorkspace.assertNoSecretFiles")(function* ({
  sandbox,
  localPath,
}: AssertNoSecretFilesOptions) {
  const untracked = yield* sandbox.executeCommand({ cwd: localPath, command: UNTRACKED_FILES });
  if (untracked.exitCode !== 0) {
    return yield* new CodingEnvironmentUnavailableError({
      message: "The coding environment couldn't list the new files for this commit.",
    });
  }

  const newFiles = listed(untracked.stdout, "\0");
  if (Array.isEmptyReadonlyArray(newFiles)) return;

  const scanned = yield* sandbox.executeCommand({ cwd: localPath, command: TOKEN_SCAN });
  const flagged = Array.dedupe([
    ...Array.filter(newFiles, secretLookingPath),
    ...Array.intersection(listed(scanned.stdout, "\n"), newFiles),
  ]);
  if (!Array.isNonEmptyReadonlyArray(flagged)) return;

  return yield* secretFilesError({
    flagged,
    refusal: "Nothing was committed, because these new files look like they hold secrets",
    suggestedRecovery:
      "Delete them, or add them to .gitignore if they only belong in the sandbox. If one should be committed, take the secret-looking value out of it. Then commit again.",
  });
});

export const assertNoSecretPaths = Effect.fn("codingWorkspace.assertNoSecretPaths")(function* (
  paths: ReadonlyArray<string>,
) {
  const flagged = Array.dedupe(Array.filter(paths, secretLookingPath));
  if (!Array.isNonEmptyReadonlyArray(flagged)) return;

  return yield* secretFilesError({
    flagged,
    refusal:
      "Nothing was pushed, because commits on this branch add files that look like they hold secrets",
    suggestedRecovery:
      "Take them out of the branch history, for example by rebasing and dropping or amending the commits that add them, and add them to .gitignore if they only belong in the sandbox. Then submit again.",
  });
});
