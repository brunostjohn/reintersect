<script module lang="ts">
  import type {
    AppDeliveriesPage,
    AppEnvVar,
    AppRuntimeLogEntry,
    AppSourceGithubTarget,
  } from "./types";

  export type StoryRows<T> = "loading" | "error" | T;

  export type StoryRow<T> = "loading" | "error" | "notFound" | T;
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { untrack } from "svelte";
  import { COMPLETE, ERRORED, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import {
    STORY_GITHUB_REPOSITORIES,
    STORY_GITHUB_SCOPES,
    seedGithubStory,
  } from "./AppGithubTrustDialogStory.svelte";
  import {
    appDeliveriesQueryOptions,
    appEnvVarsQueryOptions,
    appRuntimeLogsQueryOptions,
    appSourceGithubTargetQueryKey,
  } from "./appsQueries";
  import { STORY_APP_ID, STORY_MEMBERS } from "./storyApps";

  interface Props {
    children: Snippet;
    apps?: StoryRows<ReadonlyArray<unknown>>;
    app?: StoryRow<unknown>;
    appId?: string;
    envVars?: StoryRows<ReadonlyArray<AppEnvVar>>;
    deliveries?: StoryRows<AppDeliveriesPage>;
    logs?: StoryRows<ReadonlyArray<AppRuntimeLogEntry>>;
    githubTarget?: StoryRows<AppSourceGithubTarget>;
    memberRole?: "owner" | "admin" | "member";
  }

  const {
    children,
    apps = "loading",
    app = "loading",
    appId = STORY_APP_ID,
    envVars = "loading",
    deliveries = "loading",
    logs = "loading",
    githubTarget = "loading",
    memberRole = "owner",
  }: Props = $props();

  const NEVER = () => new Promise<never>(() => undefined);
  const FAILED = () => Promise.reject(new Error("The request failed"));

  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        retryOnMount: false,
        staleTime: Number.POSITIVE_INFINITY,
        refetchOnMount: false,
        refetchOnWindowFocus: false,
      },
    },
  });

  const rowsView = (state: StoryRows<unknown>, empty: unknown) => {
    if (state === "loading") return { current: empty, details: UNKNOWN };
    if (state === "error") return { current: empty, details: ERRORED };

    return { current: state, details: COMPLETE };
  };

  const appView = () => {
    if (app === "notFound") return { current: undefined, details: COMPLETE };

    return rowsView(app, undefined);
  };

  interface SeedOptions<T> {
    queryKey: ReadonlyArray<unknown>;
    state: StoryRows<T>;
    data: (value: T) => unknown;
  }

  function seed<T>({ queryKey, state, data }: SeedOptions<T>) {
    if (state === "loading") {
      void queryClient.prefetchQuery({ queryKey, queryFn: NEVER });
      return;
    }
    if (state === "error") {
      void queryClient.prefetchQuery({ queryKey, queryFn: FAILED });
      return;
    }

    queryClient.setQueryData(queryKey, data(state));
  }

  setStoryZero((queryName) => {
    if (queryName === "apps.mine") return rowsView(apps, []);
    if (queryName === "orgs.orgMembers") return rowsView(STORY_MEMBERS, []);
    if (queryName === "people.meMember") {
      return rowsView({ id: STORY_MEMBERS[0].id, role: memberRole }, undefined);
    }

    return appView();
  });

  untrack(() => {
    seedGithubStory({
      queryClient,
      appId,
      repositories: STORY_GITHUB_REPOSITORIES,
      scopes: STORY_GITHUB_SCOPES,
    });
    seed({
      queryKey: appEnvVarsQueryOptions(appId).queryKey,
      state: envVars,
      data: (rows) => rows,
    });
    seed({
      queryKey: appDeliveriesQueryOptions(appId, "all").queryKey,
      state: deliveries,
      data: (page) => ({ pages: [page], pageParams: [undefined] }),
    });
    seed({
      queryKey: appRuntimeLogsQueryOptions(appId).queryKey,
      state: logs,
      data: (entries) => entries,
    });
    seed({
      queryKey: appSourceGithubTargetQueryKey(appId),
      state: githubTarget,
      data: (target) => target,
    });
  });
</script>

<QueryClientProvider client={queryClient}>
  <main class="min-h-screen bg-background text-foreground">
    {@render children()}
  </main>
</QueryClientProvider>
