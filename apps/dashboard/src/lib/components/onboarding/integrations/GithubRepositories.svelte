<script lang="ts">
  import { m } from "@reintersect/copy/messages";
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
    m.onboarding_github_heading({
      count: repositories.length,
      nounPlural: agentNoun.lowerPlural,
    }),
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
    const prompt = encodeURIComponent(m.onboarding_github_setup_prompt({ fullName }));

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
      {m.onboarding_github_load_failed()}
    </p>
    <Button
      variant="ghost"
      size="sm"
      class="mt-2 h-8 px-2 text-[13px] text-muted-foreground"
      onclick={() => void repositoriesQuery.refetch()}
    >
      {m.common_actions_try_again()}
    </Button>
  {:else if repositories.length === 0}
    <p class="text-[13px] text-muted-foreground">
      {m.common_feedback_no_repositories_yet()}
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
            aria-label={m.onboarding_github_set_up_label({
              fullName: repository.fullName,
              nounPlural: agentNoun.lowerPlural,
            })}
            onclick={() => setUp(repository.fullName, String(repository.id))}
          >
            {m.onboarding_github_set_up({ nounPlural: agentNoun.lowerPlural })}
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
        {m.common_counts_show_more_repositories({ count: remaining })}
      </Button>
    {:else if showAll && repositories.length > LISTED_REPOSITORY_LIMIT}
      <Button
        variant="ghost"
        size="sm"
        class="mt-2 h-8 px-2 text-[13px] text-muted-foreground"
        onclick={() => (showAll = false)}
      >
        {m.common_actions_show_fewer()}
      </Button>
    {/if}
  {/if}
</div>
