<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { Button, buttonVariants, Skeleton } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { useZeroQuery } from "$lib/components/zero";
  import { useAgentNoun } from "$lib/preferences";
  import { testIdProps } from "$lib/utils";
  import CodingSessionRow from "./CodingSessionRow.svelte";

  const HEADING = m.settings_agents_coding_heading();

  const agentNoun = useAgentNoun();

  const sessionsQuery = useZeroQuery(() => queries.memories.codingSessions({}));

  const sessions = $derived(sessionsQuery.current ?? []);
  const hasSessions = $derived(sessions.length > 0);
</script>

<section aria-label={HEADING}>
  <header class="pb-4">
    <h2 class="text-sm font-medium">{HEADING}</h2>
    <p class="text-muted-foreground mt-1 text-[13px]">
      {m.settings_agents_coding_sessions_description()}
    </p>
  </header>

  <div
    class="border-muted-foreground/20 overflow-hidden rounded-xl border px-4 sm:px-5"
    {...testIdProps("agentMemoryCodingSessions")}
  >
    {#if sessionsQuery.error && !hasSessions}
      <div class="flex min-h-32 flex-col items-center justify-center px-2 py-4 text-center">
        <h3 class="text-sm font-medium">{m.settings_agents_memory_load_failed()}</h3>
        <p class="text-muted-foreground mt-1 text-[13px]">
          {m.common_feedback_check_connection_then_try_again()}
        </p>
        <Button class="mt-4" size="sm" variant="outline" onclick={() => sessionsQuery.refetch()}>
          {m.common_actions_try_again()}
        </Button>
      </div>
    {:else if sessionsQuery.loading && !hasSessions}
      <ul
        class="divide-muted-foreground/15 divide-y"
        role="status"
        aria-label={m.settings_agents_coding_sessions_loading()}
      >
        {#each [0, 1, 2] as row (row)}
          <li class="flex items-center gap-3 py-3">
            <Skeleton class="size-8 shrink-0 rounded-lg" />
            <div class="flex-1 space-y-2">
              <Skeleton class="h-4 w-1/2" />
              <Skeleton class="h-3 w-1/3" />
            </div>
            <Skeleton class="h-3 w-14" />
          </li>
        {/each}
      </ul>
    {:else if !hasSessions}
      <div class="flex min-h-32 flex-col items-center justify-center px-2 py-4 text-center">
        <h3 class="text-sm font-medium">{m.settings_agents_coding_sessions_empty_title()}</h3>
        <p class="text-muted-foreground mt-1 max-w-sm text-[13px]">
          {m.settings_agents_coding_sessions_empty_description({ nounPlural: agentNoun.lowerPlural })}
        </p>
        <a
          class={buttonVariants({ size: "sm", variant: "outline", class: "mt-4" })}
          href="/settings/mcp"
        >
          {m.common_actions_install_the_plugin()}
        </a>
      </div>
    {:else}
      <ul class="divide-muted-foreground/15 divide-y">
        {#each sessions as session (session.id)}
          <CodingSessionRow {session} />
        {/each}
      </ul>
    {/if}
  </div>
</section>
