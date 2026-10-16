<script module lang="ts">
  import type { QueryClient as StoryQueryClient } from "@tanstack/svelte-query";
  import type { AppGithubRepositories, AppGithubTrustScopes } from "./types";
  import {
    appGithubRepositoriesQueryKey,
    appGithubTrustScopesQueryKey,
  } from "./appGithubTrustDialogQueries";

  export type GithubStoryState<T> = "loading" | "failed" | T;

  const repository = (owner: string, name: string, isPrivate: boolean) => ({
    repositoryId: `${owner}-${name}`,
    owner,
    ownerAvatarUrl: `https://avatars.githubusercontent.com/${owner}?s=64`,
    name,
    fullName: `${owner}/${name}`,
    defaultBranch: name === "docs" ? "trunk" : "main",
    private: isPrivate,
  });

  const STORY_REPOSITORY_LIST = [
    repository("acme", "billing-service", true),
    repository("acme", "docs", false),
    repository("acme", "release-gate", true),
    repository("acme", "release-gate-action", false),
    repository("acme", "web", true),
  ];

  export const STORY_GITHUB_REPOSITORIES: AppGithubRepositories = {
    _tag: "Connected",
    accessUrl: "https://github.com/apps/reintersect/installations/new",
    repositories: STORY_REPOSITORY_LIST,
  };

  export const STORY_GITHUB_SCOPES: AppGithubTrustScopes = {
    defaultBranch: "main",
    branches: ["main", "release/2.4", "release/2.5", "staging"],
    environments: ["production", "staging", "preview"],
  };

  const NEVER = () => new Promise<never>(() => undefined);

  const UNAVAILABLE = () =>
    Promise.reject({
      _tag: "EffectQueryFailure",
      failure: { _tag: "AppGithubUnavailableError" },
    });

  interface SeedGithubStoryOptions {
    readonly queryClient: StoryQueryClient;
    readonly appId: string;
    readonly repositories: GithubStoryState<AppGithubRepositories>;
    readonly scopes: GithubStoryState<AppGithubTrustScopes>;
  }

  export const seedGithubStory = ({
    queryClient,
    appId,
    repositories,
    scopes,
  }: SeedGithubStoryOptions) => {
    function seed<T>(queryKey: ReadonlyArray<unknown>, state: GithubStoryState<T>) {
      if (state === "loading") {
        void queryClient.prefetchQuery({ queryKey, queryFn: NEVER });
        return;
      }
      if (state === "failed") {
        void queryClient.prefetchQuery({ queryKey, queryFn: UNAVAILABLE });
        return;
      }

      queryClient.setQueryData(queryKey, state);
    }

    seed(appGithubRepositoriesQueryKey(appId), repositories);

    STORY_REPOSITORY_LIST.forEach(({ fullName }) => {
      seed(appGithubTrustScopesQueryKey(appId, fullName), scopes);
    });
  };
</script>

<script lang="ts">
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { untrack } from "svelte";
  import AppGithubTrustDialog from "./AppGithubTrustDialog.svelte";
  import { STORY_APP_ID } from "./storyApps";

  interface Props {
    repositories: GithubStoryState<AppGithubRepositories>;
    scopes?: GithubStoryState<AppGithubTrustScopes>;
  }

  const { repositories, scopes = STORY_GITHUB_SCOPES }: Props = $props();

  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        retryOnMount: false,
        staleTime: Number.POSITIVE_INFINITY,
        refetchOnWindowFocus: false,
      },
    },
  });

  untrack(() => seedGithubStory({ queryClient, appId: STORY_APP_ID, repositories, scopes }));
</script>

<QueryClientProvider client={queryClient}>
  <main class="min-h-screen bg-background text-foreground">
    <AppGithubTrustDialog appId={STORY_APP_ID} onClose={() => undefined} />
  </main>
</QueryClientProvider>
