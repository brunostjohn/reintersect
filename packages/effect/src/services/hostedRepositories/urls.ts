import { codeStorageRemoteUrl } from "#services/codeStorage/index";
import { GITHUB_GIT_ORIGIN } from "#services/githubRepositoriesApp/index";
import { HostedRepositoryLocation } from "./model";

export const hostedRepositoryRemoteUrl = HostedRepositoryLocation.$match({
  CodeStorage: ({ name }) => codeStorageRemoteUrl({ repository: name }),
  GitHub: ({ owner, name }) => `${GITHUB_GIT_ORIGIN}/${owner}/${name}.git`,
});

export const hostedRepositoryPageUrl = HostedRepositoryLocation.$match({
  CodeStorage: () => null,
  GitHub: ({ owner, name }) => `${GITHUB_GIT_ORIGIN}/${owner}/${name}`,
});
