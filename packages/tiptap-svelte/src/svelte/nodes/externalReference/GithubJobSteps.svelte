<script lang="ts">
  import type { GithubReferenceDetails } from "@reintersect/effect/schema";
  import { githubActionState, githubDuration } from "./GithubPresentation";
  import GithubStatusIcon from "./GithubStatusIcon.svelte";

  interface Props {
    details: Extract<GithubReferenceDetails, { kind: "job" }>;
  }

  const { details }: Props = $props();
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex (Keyboard users need to scroll the stage list.) -->
<section
  aria-label="Job stages"
  tabindex="0"
  class="max-h-48 overflow-y-auto overscroll-contain rounded-lg bg-black/[0.04] p-2.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring dark:bg-black/25"
>
  {#if details.steps?.length}
    <ol
      class="flex list-none flex-col gap-2 p-0 text-[13px] text-muted-foreground"
      aria-label="Job steps"
    >
      {#each details.steps as step (step.number)}
        {@const state = githubActionState(step.status, step.conclusion)}
        <li class="flex min-w-0 items-center gap-2 py-0.5">
          <GithubStatusIcon kind="job" status={step.status} conclusion={step.conclusion} />
          <span
            class="min-w-0 flex-1 break-words"
            class:font-medium={state === "Failed" || state === "Running"}
            class:text-foreground={state === "Failed" || state === "Running"}
            >{step.name}</span
          >
          <span class="sr-only">{state}</span>
          <span class="shrink-0 text-xs tabular-nums"
            >{state === "Skipped" ? state : (githubDuration(step.durationMs) ?? state)}</span
          >
        </li>
      {/each}
    </ol>
  {:else if details.steps === null}
    <p class="text-xs text-muted-foreground">
      Step details unavailable. Open in GitHub to see the job.
    </p>
  {:else}
    <p class="text-xs text-muted-foreground">
      {details.status === "completed" ? "No steps reported for this job." : "No steps yet."}
    </p>
  {/if}
</section>
