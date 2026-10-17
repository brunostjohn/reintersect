import type { CodeStorageNamespace, CodeStorageRemoteOptions } from "./types";
import { CODE_STORAGE_API_ORIGIN, CODE_STORAGE_GIT_ORIGIN } from "./constants";

const NAMESPACE_SUFFIX = {
  default: "",
  ephemeral: "+ephemeral",
  import: "+import",
} satisfies Record<CodeStorageNamespace, string>;

export const codeStorageApiUrl = (path: string) => `${CODE_STORAGE_API_ORIGIN}/api${path}`;

export const codeStorageRepositoryUrl = (repository: string, path = "") =>
  codeStorageApiUrl(`/repos/${encodeURIComponent(repository)}${path}`);

export const codeStorageRemoteUrl = ({
  repository,
  namespace = "default",
}: CodeStorageRemoteOptions) =>
  `${CODE_STORAGE_GIT_ORIGIN}/${repository}${NAMESPACE_SUFFIX[namespace]}.git`;
