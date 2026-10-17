import type { GithubPermissionLevel } from "./types";
import { Duration } from "effect";

export const GITHUB_REPOSITORIES_APP_ID_CONFIG = "GITHUB_REPOSITORIES_APP_ID";

export const GITHUB_REPOSITORIES_APP_SLUG_CONFIG = "GITHUB_REPOSITORIES_APP_SLUG";

export const GITHUB_REPOSITORIES_APP_PRIVATE_KEY_CONFIG = "GITHUB_REPOSITORIES_APP_PRIVATE_KEY";

export const GITHUB_REPOSITORIES_API_VERSION = "2022-11-28";

export const GITHUB_REPOSITORIES_REQUEST_TIMEOUT = Duration.seconds(20);

export const GITHUB_GIT_ORIGIN = "https://github.com";

export const GITHUB_GIT_USERNAME = "x-access-token";

export const GITHUB_REPOSITORIES_REQUIRED_PERMISSIONS = {
  administration: "write",
  contents: "write",
  workflows: "write",
  actions_variables: "write",
  metadata: "read",
} as const satisfies Readonly<Record<string, GithubPermissionLevel>>;

export const GITHUB_REPOSITORY_CREATE_PERMISSIONS = {
  administration: "write",
} as const satisfies Readonly<Record<string, GithubPermissionLevel>>;

export const GITHUB_REPOSITORY_METADATA_PERMISSIONS = {
  metadata: "read",
} as const satisfies Readonly<Record<string, GithubPermissionLevel>>;

export const GITHUB_GIT_READ_PERMISSIONS = {
  contents: "read",
} as const satisfies Readonly<Record<string, GithubPermissionLevel>>;

export const GITHUB_GIT_WRITE_PERMISSIONS = {
  contents: "write",
  workflows: "write",
} as const satisfies Readonly<Record<string, GithubPermissionLevel>>;

export const GITHUB_VARIABLES_PERMISSIONS = {
  actions_variables: "write",
} as const satisfies Readonly<Record<string, GithubPermissionLevel>>;
