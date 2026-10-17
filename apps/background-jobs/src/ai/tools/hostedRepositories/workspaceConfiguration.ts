import type { SandboxFolderOptions } from "./types";
import { posix } from "node:path";
import {
  WORKSPACE_CONFIGURATION_PATH,
  WORKSPACE_LOCKFILES,
  workspaceConfiguration,
} from "create-reintersect/workspaceConfiguration";
import { Array, Effect, HashSet, Option, String } from "effect";
import { HostedRepositoryGitError } from "#hostedRepositories/index";
import { shellQuote } from "#services/codingWorkspaceHelpers";
import { packageManagerPin } from "#services/codingWorkspaceSetup";
import { HOSTED_NEW_REPOSITORY } from "./constants";

const PACKAGE_JSON = "package.json";

type WorkspaceConfigurationState = "existing" | "added";

const folderFailure = (message: string) =>
  new HostedRepositoryGitError({
    repositoryId: HOSTED_NEW_REPOSITORY,
    operation: "commit",
    message,
  });

const unreadableFolder = () => folderFailure("The sandbox couldn't read the folder");

export const ensureWorkspaceConfiguration = Effect.fn(
  "ai.hostedRepositories.workspaceConfiguration",
)(function* ({ sandbox, path }: SandboxFolderOptions) {
  const listing = yield* sandbox.executeCommand({ command: `ls -1A -- ${shellQuote(path)}` }).pipe(
    Effect.mapError(unreadableFolder),
    Effect.filterOrFail(({ exitCode }) => exitCode === 0, unreadableFolder),
  );
  const entries = HashSet.fromIterable(
    Array.filter(String.split(listing.stdout, "\n"), (entry) => entry !== "" && entry !== ".git"),
  );

  if (HashSet.size(entries) === 0) return Option.none<WorkspaceConfigurationState>();
  if (HashSet.has(entries, WORKSPACE_CONFIGURATION_PATH)) {
    return Option.some<WorkspaceConfigurationState>("existing");
  }

  const packageManager = Option.match(
    Array.findFirst(WORKSPACE_LOCKFILES, ({ lockfile }) => HashSet.has(entries, lockfile)),
    { onNone: () => "npm" as const, onSome: (found) => found.packageManager },
  );
  const packageManagerPinned = yield* Effect.if(HashSet.has(entries, PACKAGE_JSON), {
    onTrue: () =>
      sandbox.readFile({ path: posix.join(path, PACKAGE_JSON) }).pipe(
        Effect.map((content) =>
          Option.exists(packageManagerPin(content), ({ tool }) => tool === packageManager),
        ),
        Effect.mapError(unreadableFolder),
      ),
    onFalse: () => Effect.succeed(false),
  });

  yield* sandbox
    .writeFile({
      path: posix.join(path, WORKSPACE_CONFIGURATION_PATH),
      content: workspaceConfiguration({ packageManager, packageManagerPinned }),
    })
    .pipe(
      Effect.mapError(() =>
        folderFailure(`The sandbox couldn't add ${WORKSPACE_CONFIGURATION_PATH} to the folder`),
      ),
    );

  return Option.some<WorkspaceConfigurationState>("added");
});
