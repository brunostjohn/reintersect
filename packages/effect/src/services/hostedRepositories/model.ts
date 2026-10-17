import type { Option } from "effect";
import type { GithubRepositoryUnavailableReason } from "./errors";
import type { GithubRepositoryTarget, HostedPushRefusal } from "./types";
import { Data } from "effect";

export type HostedRepositoryLocation = Data.TaggedEnum<{
  CodeStorage: { readonly name: string };
  GitHub: { readonly owner: string; readonly name: string; readonly repositoryId: string };
}>;

export const HostedRepositoryLocation = Data.taggedEnum<HostedRepositoryLocation>();

export type HostedRepositoryGithubLocation = Data.TaggedEnum.Value<
  HostedRepositoryLocation,
  "GitHub"
>;

export type HostedRepositoryProviderChoice = Data.TaggedEnum<{
  GitHub: { readonly target: GithubRepositoryTarget };
  CodeStorage: {
    readonly githubUnavailableReason: Option.Option<GithubRepositoryUnavailableReason>;
  };
  Unavailable: {
    readonly githubUnavailableReason: Option.Option<GithubRepositoryUnavailableReason>;
  };
}>;

export const HostedRepositoryProviderChoice = Data.taggedEnum<HostedRepositoryProviderChoice>();

export type HostedPushPlan = Data.TaggedEnum<{
  Bootstrap: { readonly branch: string };
  FastForward: { readonly branch: string; readonly remoteHead: string };
  Refused: { readonly reason: HostedPushRefusal };
}>;

export const HostedPushPlan = Data.taggedEnum<HostedPushPlan>();
