import type { HostedRepositoryRecord } from "@reintersect/effect/services";
import { posix } from "node:path";
import { githubRepositoryBaseName } from "@reintersect/effect/services";
import { Option } from "effect";
import { SANDBOX_WORKSPACE_DIR } from "#services/codingWorkspaceTypes";
import { HOSTED_APP_SOURCE_DIRECTORY, HOSTED_REPOSITORY_DIRECTORY } from "./constants";

const TRAILING_SLASHES = /\/+$/u;

export const sandboxFolder = (path: string) => {
  const absolute = posix
    .normalize(posix.isAbsolute(path) ? path : posix.join(SANDBOX_WORKSPACE_DIR, path))
    .replace(TRAILING_SLASHES, "");

  return Option.liftPredicate(absolute, (folder) => folder.startsWith(`${SANDBOX_WORKSPACE_DIR}/`));
};

export const defaultCheckoutFolder = (repository: HostedRepositoryRecord) =>
  posix.join(
    repository.kind === "AppSource" ? HOSTED_APP_SOURCE_DIRECTORY : HOSTED_REPOSITORY_DIRECTORY,
    githubRepositoryBaseName(repository.name),
  );
