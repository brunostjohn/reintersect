<script lang="ts">
  import type { PlaygroundIssue } from "./playgroundFailures";
  import type { PlaygroundDraftProblem } from "./playgroundProps";
  import CircleAlert from "@lucide/svelte/icons/circle-alert";
  import { m } from "@reintersect/copy/messages";

  interface Props {
    id: string;
    problem: PlaygroundDraftProblem | undefined;
    rejected: ReadonlyArray<PlaygroundIssue> | undefined;
    hint: string;
  }

  const { id, problem, rejected, hint }: Props = $props();
</script>

{#snippet error(text: string)}
  <p class="flex items-start gap-1.5 text-pretty text-[13px] leading-5 text-foreground">
    <span class="flex h-5 shrink-0 items-center" aria-hidden="true">
      <CircleAlert class="size-3.5 text-destructive" />
    </span>
    {text}
  </p>
{/snippet}

<div {id} class="flex min-w-0 flex-col gap-2" aria-live="polite">
  {#if problem}
    {@render error(
      problem === "syntax" ? m.apps_playground_props_syntax() : m.apps_playground_props_not_object(),
    )}
  {:else if rejected && rejected.length > 0}
    {@render error(m.apps_playground_props_rejected())}
    <ul class="flex min-w-0 flex-col gap-1.5 ps-5">
      {#each rejected as issue, index (`${issue.path}:${index}`)}
        <li class="flex min-w-0 flex-col gap-0.5 text-xs leading-4">
          {#if issue.path}
            <code class="break-all font-mono text-foreground">{issue.path}</code>
          {/if}
          <span class="text-pretty text-muted-foreground">{issue.message}</span>
        </li>
      {/each}
    </ul>
  {:else}
    <p class="text-pretty text-[13px] leading-5 text-muted-foreground">{hint}</p>
  {/if}
</div>
