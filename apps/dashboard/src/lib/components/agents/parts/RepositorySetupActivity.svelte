<script lang="ts">
  import type { CodingToolPart, OpenedRepositoryOutput } from "./codingActivity";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { Array } from "effect";
  import { useZeroQuery } from "$lib/components/zero";
  import ChainStep from "./ChainStep.svelte";
  import { getCodingToolName, resolveRepositorySetup, visibleSetupSteps } from "./codingActivity";
  import { getCodingActivityIcon, repositorySetupLabelParts } from "./codingLabels";
  import PartActivity from "./PartActivity.svelte";
  import RepositoryMemoryCard from "./RepositoryMemoryCard.svelte";
  import RepositorySetupStep from "./RepositorySetupStep.svelte";

  interface Props {
    part: CodingToolPart;
    repository: OpenedRepositoryOutput;
    isLast: boolean;
    shimmer: boolean;
    conversationId?: string;
  }

  const SETUP_TICK_MS = 250;

  const { part, repository, isLast, shimmer, conversationId }: Props = $props();

  const settled = $derived(part.state === "output-available" && !part.preliminary);
  const taskId = $derived(repository.setup?.taskId);
  const awaitingTask = $derived(settled && repository.setup?.state === "running");

  const tasks = useZeroQuery(
    () =>
      conversationId !== undefined && awaitingTask
        ? queries.ai.conversationTasks({ conversationId })
        : undefined,
    { ttl: "1m" },
  );
  const task = $derived((tasks.current ?? []).find(({ id }) => id === taskId));
  const setup = $derived(resolveRepositorySetup({ setup: repository.setup, settled, task }));

  const setupSteps = $derived(visibleSetupSteps(setup?.steps ?? []));
  const setupWarnings = $derived(Array.dedupe(setup?.warnings ?? []));
  const running = $derived(setup?.state === "running");

  let nowMs = $state(Date.now());

  $effect(() => {
    if (!running) return;

    const timer = setInterval(() => (nowMs = Date.now()), SETUP_TICK_MS);

    return () => clearInterval(timer);
  });

  const setupDurationMs = $derived.by(() => {
    if (setup === undefined) return;
    if (setup.startedAtMs === undefined) return setup.durationMilliseconds;

    return Math.max(setup.durationMilliseconds, nowMs - setup.startedAtMs);
  });
  const labelParts = $derived(
    repositorySetupLabelParts({
      fullName: repository.fullName,
      state: settled ? setup?.state : "running",
    }),
  );
  const activity = $derived({
    icon: getCodingActivityIcon(getCodingToolName(part)),
    label: labelParts.map(({ text }) => text).join(""),
    labelParts,
  });

  let open = $state(false);
</script>

{#snippet detail()}
  <div
    data-repository-setup
    data-setup-state={setup?.state}
    class="bg-muted/30 rounded-md border px-3 py-2 text-xs"
  >
    <div class="flex items-center gap-2">
      <p class="text-foreground min-w-0 flex-1 truncate font-medium">{repository.fullName}</p>
      {#if setupDurationMs !== undefined}
        <span
          class="bg-muted text-muted-foreground shrink-0 rounded-full px-2 py-0.5 font-mono text-[11px] tabular-nums"
        >
          {m.common_time_seconds_compact({ seconds: (setupDurationMs / 1000).toFixed(1) })}
        </span>
      {/if}
    </div>
    <p class="text-muted-foreground mt-0.5 truncate font-mono text-[11px]">{repository.branch}</p>

    {#if setupSteps.length > 0}
      <div class="mt-2 space-y-1">
        {#each setupSteps as step, index (`${index}-${step.command}`)}
          <RepositorySetupStep {step} />
        {/each}
      </div>
    {/if}

    {#if setup?.message}
      <p
        data-setup-message
        class={cn(
          "mt-2 break-words whitespace-pre-wrap",
          setup.state === "completed" ? "text-muted-foreground" : "text-destructive",
        )}
      >
        {setup.message}
      </p>
    {/if}

    {#each setupWarnings as warning (warning)}
      <p class="mt-2 text-amber-600 dark:text-amber-400">{warning}</p>
    {/each}
  </div>
{/snippet}

{#snippet repositoryMemory()}
  <RepositoryMemoryCard repositoryId={repository.repositoryId} fullName={repository.fullName} />
{/snippet}

<ChainStep
  {isLast}
  expandable
  {detail}
  {open}
  onOpenChange={(next) => (open = next)}
  trailing={repositoryMemory}
>
  <PartActivity {activity} {shimmer} />
</ChainStep>
