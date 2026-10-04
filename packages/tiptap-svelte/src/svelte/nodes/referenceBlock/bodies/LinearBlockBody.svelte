<script lang="ts">
  import type { ReferenceBlockBodyProps } from "#svelte/nodes/externalReference/providers/types.ts";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import LinearPriorityIcon from "#svelte/nodes/externalReference/LinearPriorityIcon.svelte";
  import { linearDescriptionDocument } from "#svelte/nodes/externalReference/linearDescription.ts";
  import { referenceDateRangeLabel } from "#svelte/nodes/externalReference/referenceFormats.ts";
  import { REFERENCE_TAG_CLASS } from "#svelte/nodes/externalReference/visual.ts";
  import PreviewExcerpt from "#svelte/preview/PreviewExcerpt.svelte";

  const { details }: ReferenceBlockBodyProps = $props();

  const META_CLASS =
    "flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] leading-[1.4] text-muted-foreground";

  const linear = $derived(details.provider === "linear" ? details : undefined);
  const issue = $derived(
    linear?.kind === "project" || linear?.kind === "cycle" ? undefined : linear,
  );
  const project = $derived(linear?.kind === "project" ? linear : undefined);
  const cycle = $derived(linear?.kind === "cycle" ? linear : undefined);

  const description = $derived(
    issue?.description?.trim() ? linearDescriptionDocument(issue.description) : null,
  );
  const hasPriority = $derived((issue?.priorityValue ?? 0) > 0);
  const labels = $derived(issue?.labels ?? []);

  const cycleDates = $derived(referenceDateRangeLabel(cycle?.startsAt, cycle?.endsAt));
  const cycleCounts = $derived(
    cycle?.issueCounts
      ? m.editor_references_linear_cycle_completion({
          completed: cycle.issueCounts.completed,
          total: cycle.issueCounts.total,
        })
      : undefined,
  );
</script>

{#snippet progressBar(progress: number | null)}
  {#if progress !== null}
    <div
      class="h-1 w-full max-w-[280px] overflow-hidden rounded-full bg-muted"
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(progress * 100)}
      aria-label={m.editor_references_linear_progress_label()}
    >
      <div
        class="h-full rounded-full bg-foreground/70"
        style:width="{Math.min(Math.max(progress, 0), 1) * 100}%"
      ></div>
    </div>
  {/if}
{/snippet}

{#if issue}
  <div class="flex min-w-0 flex-col gap-2" data-linear-body="issue">
    {#if description}
      <PreviewExcerpt
        content={description}
        class="text-[13px] leading-[1.5] text-muted-foreground [&>p]:line-clamp-3 [&>p]:max-h-[58.5px] [&>p]:[mask-image:none]"
      />
    {/if}
    {#if hasPriority || labels.length > 0}
      <div class={META_CLASS}>
        {#if hasPriority}
          <span class="inline-flex shrink-0 items-center gap-1.5">
            <LinearPriorityIcon priority={issue.priorityValue} />
            {issue.priority}
          </span>
        {/if}
        {#each labels as label (label.id)}
          <span
            class={cn(REFERENCE_TAG_CLASS, "max-w-[16ch] gap-1.5 bg-muted text-muted-foreground")}
            title={label.name}
          >
            <span
              class="size-2 shrink-0 rounded-full"
              style:background-color={label.color ?? "currentColor"}
            ></span>
            <span class="truncate">{label.name}</span>
          </span>
        {/each}
      </div>
    {/if}
  </div>
{:else if project}
  <div class="flex min-w-0 flex-col gap-2" data-linear-body="project">
    {@render progressBar(project.progress)}
  </div>
{:else if cycle}
  <div class="flex min-w-0 flex-col gap-2" data-linear-body="cycle">
    {#if cycleDates}
      <p class="text-[13px] leading-[1.4] text-muted-foreground tabular-nums">{cycleDates}</p>
    {/if}
    {@render progressBar(cycle.progress)}
    {#if cycleCounts}
      <p class="text-[13px] leading-[1.4] text-muted-foreground tabular-nums">{cycleCounts}</p>
    {/if}
  </div>
{/if}
