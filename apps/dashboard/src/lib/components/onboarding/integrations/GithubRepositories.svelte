<script lang="ts">
  import { Button, Skeleton } from "@reintersect/ui";
  import { createQuery } from "@tanstack/svelte-query";
  import { Effect } from "effect";
  import { watch } from "runed";
  import { goto } from "$app/navigation";
  import { analytics } from "$lib/analytics";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { eq, IntegrationsRPCClient } from "$lib/effect";
  import { useAgentNoun } from "$lib/preferences";

  const LISTED_REPOSITORY_LIMIT = 8;
  const SKELETON_ROWS = 4;

  const auth = useAuthContext();
  const agentNoun = useAgentNoun();

  const repositoriesQuery = createQuery(() =>
    eq.queryOptions({
      queryKey: ["integrations", "github", "repositories", auth.orgId],
      queryFn: Effect.fnUntraced(function* () {
        const client = yield* IntegrationsRPCClient;

        return yield* client.ListWorkspaceGithubRepositories();
      }),
    }),
  );

  let showAll = $state(false);
  const repositories = $derived(repositoriesQuery.data?.repositories ?? []);
  const listed = $derived(showAll ? repositories : repositories.slice(0, LISTED_REPOSITORY_LIMIT));
  const remaining = $derived(Math.max(repositories.length - LISTED_REPOSITORY_LIMIT, 0));
  const heading = $derived(
    repositories.length === 1
      ? `1 repository ready for ${agentNoun.lowerPlural}`
      : `${repositories.length} repositories ready for ${agentNoun.lowerPlural}`,
  );

  let reported = $state(false);

  watch(
    () => repositoriesQuery.isSuccess,
    (isSuccess) => {
      if (!isSuccess || reported) return;

      reported = true;

      analytics.capture("onboarding_github_repositories_shown", { count: repositories.length });
    },
  );

  const setUp = (fullName: string, repositoryId: string) => {
    const prompt = encodeURIComponent(`Set up reintersect.toml for ${fullName}`);

    analytics.capture("onboarding_github_repo_setup_clicked", { repository_id: repositoryId });

    void goto(`/agents?prompt=${prompt}`);
  };
</script>

<div class="mt-4 rounded-xl border border-muted-foreground/20 px-4 py-3.5 sm:px-5">
  {#if repositoriesQuery.isPending}
    <Skeleton class="h-4 w-48" />
    <div class="mt-3 flex flex-col gap-2">
      {#each Array.from({ length: SKELETON_ROWS }, (_, index) => index) as row (row)}
        <div class="flex items-center justify-between gap-3">
          <Skeleton class="h-4 w-40" />
          <Skeleton class="h-8 w-28 rounded-md" />
        </div>
      {/each}
    </div>
  {:else if repositoriesQuery.isError}
    <p class="text-[13px] text-muted-foreground">
      Couldn't load your repositories from GitHub. Try again.
    </p>
    <Button
      variant="ghost"
      size="sm"
      class="mt-2 h-8 px-2 text-[13px] text-muted-foreground"
      onclick={() => void repositoriesQuery.refetch()}
    >
      Try again
    </Button>
  {:else if repositories.length === 0}
    <p class="text-[13px] text-muted-foreground">
      No repositories yet. Choose the repositories the Reintersect app can use on GitHub.
    </p>
  {:else}
    <p class="text-sm font-medium">{heading}</p>
    <ul class="mt-3 flex flex-col gap-2">
      {#each listed as repository (repository.id)}
        <li class="flex items-center justify-between gap-3">
          <span class="truncate text-[13px] text-muted-foreground" title={repository.fullName}>
            {repository.fullName}
          </span>
          <Button
            variant="outline"
            size="sm"
            class="h-8 shrink-0 px-3 text-[13px]"
            aria-label={`Set up ${repository.fullName} for ${agentNoun.lowerPlural}`}
            onclick={() => setUp(repository.fullName, String(repository.id))}
          >
            Set up for {agentNoun.lowerPlural}
          </Button>
        </li>
      {/each}
    </ul>
    {#if remaining > 0 && !showAll}
      <Button
        variant="ghost"
        size="sm"
        class="mt-2 h-8 px-2 text-[13px] text-muted-foreground"
        onclick={() => (showAll = true)}
      >
        {remaining === 1 ? "Show 1 more repository" : `Show ${remaining} more repositories`}
      </Button>
    {:else if showAll && repositories.length > LISTED_REPOSITORY_LIMIT}
      <Button
        variant="ghost"
        size="sm"
        class="mt-2 h-8 px-2 text-[13px] text-muted-foreground"
        onclick={() => (showAll = false)}
      >
        Show fewer
      </Button>
    {/if}
  {/if}
</div>
