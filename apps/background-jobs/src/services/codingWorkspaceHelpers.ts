import type { FileChangeSet } from "#ai/tools/coding/schemas";
import { createHash } from "node:crypto";
import { posix } from "node:path";
import { redactSecrets } from "@reintersect/effect/utils";
import { Effect, Schema } from "effect";
import { CodingActionableError, CodingEnvironmentUnavailableError } from "#ai/tools/coding/errors";
import { SANDBOX_DISPLAY_DIR, SANDBOX_WORKSPACE_DIR } from "./codingWorkspaceTypes";

export const shellQuote = (value: string) => `'${value.replaceAll("'", "'\"'\"'")}'`;
export const hash = (content: string) => createHash("sha256").update(content).digest("hex");
export const repositoryToolchainRoot = (repositoryId: string) =>
  `/vercel/sandbox/.reintersect/toolchains/${hash(repositoryId).slice(0, 32)}`;
export const REPOSITORY_PROVISIONED_TOOLS = [
  "node",
  "npm",
  "bun",
  "pnpm",
  "yarn",
  "uv",
  "python",
] as const;
export const withRepositoryToolchain = (repositoryId: string, command: string) => {
  const root = repositoryToolchainRoot(repositoryId);
  const paths = [
    ...REPOSITORY_PROVISIONED_TOOLS.map((tool) => `${root}/${tool}/bin`),
    `${root}/bin`,
  ];

  return `export PATH=${shellQuote(paths.join(":"))}:$PATH UV_PYTHON_INSTALL_DIR=${shellQuote(`${root}/python`)} UV_PYTHON_BIN_DIR=${shellQuote(`${root}/python/bin`)}; ${command}`;
};
export const visibleText = redactSecrets;
export const runtimeSandboxText = (text: string) =>
  text.replaceAll(SANDBOX_DISPLAY_DIR, SANDBOX_WORKSPACE_DIR);
export const visibleRuntimeText = (text: string, sensitiveValues: ReadonlyArray<string> = []) =>
  redactSecrets(text, sensitiveValues).replaceAll(SANDBOX_WORKSPACE_DIR, SANDBOX_DISPLAY_DIR);
export const visibleErrorMessage = (message: string) => visibleRuntimeText(message).slice(-4000);

interface RepositoryPublicationState {
  readonly status: string;
  readonly sourceHeadSha: string;
  readonly baseSha: string;
  readonly publishedSourceHeadSha: string | null;
  readonly pullRequestNumber: number | null;
  readonly pullRequestState: string | null;
}

export const repositoryPublicationIsCurrent = (state: RepositoryPublicationState) =>
  state.status === "" &&
  (state.sourceHeadSha === state.baseSha ||
    (state.sourceHeadSha === state.publishedSourceHeadSha && state.pullRequestNumber !== null));

export type PullRequestLifecycleState = "open" | "closed" | "merged";

export const storedPullRequestState = ({
  draft,
  state,
}: {
  draft: boolean;
  state: PullRequestLifecycleState;
}) => (state === "open" && draft ? "draft" : state);

export const pullRequestPresentation = (stored: string | null) => {
  if (stored === "merged") return { draft: false, state: "merged" as const };
  if (stored === "closed") return { draft: false, state: "closed" as const };

  return { draft: stored !== "open", state: "open" as const };
};

const changeStatus = (created: boolean, deleted: boolean) => {
  if (created) return "created" as const;
  if (deleted) return "deleted" as const;
  return "modified" as const;
};

export const fileChangeSet = (patch: string): FileChangeSet => {
  const sections = patch.split(/(?=^diff --git )/m).filter(Boolean);
  const changes = sections.flatMap((section) => {
    const header = /^diff --git a\/(.+) b\/(.+)$/m.exec(section);
    if (header === null) return [];

    const additions = section
      .split("\n")
      .filter((line) => line.startsWith("+") && !line.startsWith("+++ ")).length;
    const deletions = section
      .split("\n")
      .filter((line) => line.startsWith("-") && !line.startsWith("--- ")).length;
    const hashes = /^index ([0-9a-f]+)\.\.([0-9a-f]+)/m.exec(section);
    const created = section.includes("new file mode");
    const deleted = section.includes("deleted file mode");
    const binary = section.includes("Binary files ") || section.includes("GIT binary patch");

    return [
      {
        path: deleted ? header[1] : header[2],
        status: changeStatus(created, deleted),
        patch: binary ? `${header[0]}\nBinary file changed.` : section,
        binary,
        additions,
        deletions,
        beforeHash: hashes?.[1],
        afterHash: hashes?.[2],
      },
    ];
  });
  const additions = changes.reduce((sum, change) => sum + change.additions, 0);
  const deletions = changes.reduce((sum, change) => sum + change.deletions, 0);

  return {
    changes,
    summary: changes.length === 0 ? "No changes." : `+${additions} -${deletions}`,
  };
};

export const validatePath = (path: string): Effect.Effect<string, CodingActionableError> => {
  const segments = path.split("/");

  if (path.includes("\0")) {
    return Effect.fail(
      new CodingActionableError({
        code: "INVALID_PATH",
        path: visibleRuntimeText(path),
        message: "Repository paths can't contain the null character.",
        suggestedRecovery: "Use a valid repository-relative path.",
      }),
    );
  }
  if (path.startsWith("/") || segments.includes("..")) {
    return Effect.fail(
      new CodingActionableError({
        code: "PATH_OUTSIDE_REPOSITORY",
        path: visibleRuntimeText(path),
        message: "Use a repository-relative path that stays inside the open repository.",
        suggestedRecovery: "Remove absolute or parent-directory path segments.",
      }),
    );
  }

  const normalized = segments.filter((segment) => segment !== "" && segment !== ".").join("/");

  return Effect.succeed(normalized === "" ? "." : normalized);
};

const stripTrailingSlashes = (path: string) => path.replace(/\/+$/, "");

export const resolveSandboxCwd = (cwd: string | undefined) =>
  posix.resolve(SANDBOX_WORKSPACE_DIR, runtimeSandboxText((cwd ?? ".").trim()));

export const resolveCommandCwd = (localPath: string, cwd: string | undefined) => {
  const requested = cwd === undefined ? "." : stripTrailingSlashes(runtimeSandboxText(cwd.trim()));
  if (requested === "" || requested === ".") return Effect.succeed(localPath);
  if (!requested.startsWith("/")) {
    return validatePath(requested).pipe(
      Effect.map((relative) => (relative === "." ? localPath : `${localPath}/${relative}`)),
    );
  }
  return Effect.succeed(posix.resolve(requested));
};

export const environmentFailure =
  (operation: string) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    effect.pipe(
      Effect.tapErrorCause((cause) =>
        Effect.logWarning("A coding environment operation failed", cause).pipe(
          Effect.annotateLogs({ operation }),
        ),
      ),
      Effect.mapError((error) =>
        Schema.is(CodingActionableError)(error)
          ? error
          : new CodingEnvironmentUnavailableError({
              message: `The coding environment couldn't ${operation}.`,
            }),
      ),
    );
