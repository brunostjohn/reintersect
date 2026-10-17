import { Array, Match, String } from "effect";
import {
  HOSTED_REPOSITORY_FALLBACK_NAME,
  HOSTED_REPOSITORY_GITHUB_NAME_ATTEMPTS,
  HOSTED_REPOSITORY_GITHUB_NAME_MAX,
} from "./constants";

const INVALID_NAME_CHARACTERS = /[^a-z0-9._-]+/gu;
const REPEATED_DASHES = /-{2,}/gu;
const EDGE_PUNCTUATION = /^[-._]+|[-._]+$/gu;

export const codeStorageNamespace = (appEnv: string) =>
  Match.value(appEnv.trim().toLowerCase()).pipe(
    Match.when("production", () => "production"),
    Match.when("staging", () => "staging"),
    Match.orElse(() => "development"),
  );

interface CodeStorageRepositoryNameOptions {
  readonly namespace: string;
  readonly workspaceId: string;
  readonly repositoryId: string;
}

export const codeStorageRepositoryName = ({
  namespace,
  workspaceId,
  repositoryId,
}: CodeStorageRepositoryNameOptions) => `${namespace}/${workspaceId}/${repositoryId}`;

export const githubRepositoryBaseName = (name: string) => {
  const slug = name
    .trim()
    .toLowerCase()
    .replace(INVALID_NAME_CHARACTERS, "-")
    .replace(REPEATED_DASHES, "-")
    .slice(0, HOSTED_REPOSITORY_GITHUB_NAME_MAX)
    .replace(EDGE_PUNCTUATION, "");

  return String.isEmpty(slug) ? HOSTED_REPOSITORY_FALLBACK_NAME : slug;
};

export const githubRepositoryNameCandidates = (name: string) => {
  const base = githubRepositoryBaseName(name);

  return Array.prepend(
    Array.makeBy(HOSTED_REPOSITORY_GITHUB_NAME_ATTEMPTS - 1, (index) => `${base}-${index + 2}`),
    base,
  );
};
