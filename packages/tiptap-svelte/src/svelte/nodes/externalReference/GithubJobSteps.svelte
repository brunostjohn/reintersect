<script lang="ts">
  import type { GithubReferenceDetails } from "@reintersect/effect/schema";
  import { m } from "@reintersect/copy/messages";
  import {
    githubActionState,
    githubDuration,
    githubStepElapsedDuration,
  } from "./GithubPresentation";
  import GithubStatusIcon from "./GithubStatusIcon.svelte";
  import { centreRunningRow } from "./githubRunningRow";

  interface Props {
    details: Extract<GithubReferenceDetails, { kind: "job" }>;
    now?: number;
  }

  const { details, now = Date.now() }: Props = $props();

  const steps = $derived(details.steps);

  let list = $state<HTMLElement | null>(null);

  $effect(() => {
    void steps;
    if (list) centreRunningRow(list);
  });
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex (Keyboard users need to scroll the stage list.) -->
<section
  aria-label={m.editor_references_github_job_stages_label()}
  tabindex="0"
  class="relative max-h-48 overflow-y-auto overscroll-contain rounded-lg border border-[color:var(--thread-edge,hsl(var(--border)/0.7))] focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring"
  bind:this={list}
>
  {#if steps?.length}
    <ol
      class="flex list-none flex-col divide-y divide-[color:var(--thread-rule,hsl(var(--border)/0.6))] p-0 text-[13px] text-muted-foreground"
      aria-label={m.editor_references_github_job_steps_label()}
    >
      {#each steps as step, index (step.number)}
        {@const state = githubActionState(step.status, step.conclusion)}
        <li
          class="flex min-w-0 items-center gap-2 px-3 py-2"
          data-running={step.status === "in_progress" ? "" : undefined}
        >
          <GithubStatusIcon kind="job" status={step.status} conclusion={step.conclusion} />
          <span
            class="min-w-0 flex-1 break-words"
            class:font-medium={state === "Failed" || state === "Running"}
            class:text-foreground={state === "Failed" || state === "Running"}
            >{step.name}</span
          >
          <span class="sr-only">{state}</span>
          <span class="shrink-0 text-xs tabular-nums"
            >{state === "Skipped" ? state : (githubDuration(githubStepElapsedDuration({ job: details, index, now })) ?? state)}</span
          >
        </li>
      {/each}
    </ol>
  {:else if steps === null}
    <p class="p-3 text-xs text-muted-foreground">
      {m.editor_references_github_steps_unavailable()}
    </p>
  {:else}
    <p class="p-3 text-xs text-muted-foreground">
      {details.status === "completed"
        ? m.editor_references_github_steps_empty_completed()
        : m.editor_references_github_steps_empty()}
    </p>
  {/if}
</section>
