<script lang="ts">
  import type { LinearProjectDetails } from "@reintersect/effect/schema";
  import ArrowUpRight from "@lucide/svelte/icons/arrow-up-right";
  import List from "@lucide/svelte/icons/list";
  import User from "@lucide/svelte/icons/user";
  import { m } from "@reintersect/copy/messages";
  import { useIsPhone } from "@reintersect/ui/isMobile";
  import { String as EffectString } from "effect";
  import PreviewExcerpt from "#svelte/preview/PreviewExcerpt.svelte";
  import LinearIcon from "./LinearIcon.svelte";
  import LinearStatusIcon from "./LinearStatusIcon.svelte";
  import { linearDescriptionDocument } from "./linearDescription";
  import { referenceDateRangeLabel, referenceProgressLabel } from "./referenceFormats";
  import {
    REFERENCE_CARD_OPEN_CLASS,
    REFERENCE_CARD_PHONE_OPEN_CLASS,
    REFERENCE_CARD_SEGMENT_CLASS,
  } from "./visual";

  interface Props {
    project: LinearProjectDetails;
  }

  const { project }: Props = $props();

  const isPhone = useIsPhone();
  const description = $derived(
    project.description ? linearDescriptionDocument(project.description) : null,
  );
  const dates = $derived(referenceDateRangeLabel(project.startDate, project.targetDate));
  const progress = $derived(referenceProgressLabel(project.progress));
  const teams = $derived(project.teams.join(", "));
  const state = $derived(project.state === null ? null : EffectString.capitalize(project.state));
  const issues = $derived(
    project.issueCount === null
      ? undefined
      : m.editor_references_linear_project_issue_count({ count: project.issueCount }),
  );
</script>

{#snippet openLink(cls: string, size: string)}
  <a href={project.url} target="_blank" rel="noopener noreferrer" class={cls}>
    {m.editor_references_linear_open()} <ArrowUpRight class={size} aria-hidden="true" />
  </a>
{/snippet}

<div class="flex min-w-0 flex-col gap-2.5 px-4 pb-3 pt-3.5">
  <div class="flex items-center gap-1.5 text-xs text-muted-foreground">
    <a
      href={project.url}
      target="_blank"
      rel="noopener noreferrer"
      class="flex min-w-0 items-center gap-1.5 {REFERENCE_CARD_SEGMENT_CLASS}"
    >
      <span class="flex shrink-0 [&>svg]:size-3"><LinearIcon /></span>
      <span class="whitespace-nowrap font-medium"
        >{m.editor_references_linear_project_label()}</span
      >
      {#if teams}
        <span class="min-w-0 truncate">{teams}</span>
      {/if}
    </a>
    {#if dates}
      <span class="ml-auto shrink-0 whitespace-nowrap text-muted-foreground/70">{dates}</span>
    {/if}
  </div>

  <a
    href={project.url}
    target="_blank"
    rel="noopener noreferrer"
    class="block {REFERENCE_CARD_SEGMENT_CLASS}"
  >
    <p class="line-clamp-2 text-[15px] font-medium leading-[1.3] text-foreground">
      {project.name}
    </p>
    {#if description}
      <PreviewExcerpt
        content={description}
        class="mt-1.5 text-[13px] leading-[1.5] text-muted-foreground"
      />
    {/if}
  </a>

  <div class="flex flex-wrap items-center gap-x-[7px] gap-y-1 text-xs text-muted-foreground/80">
    {#if state}
      <span class="inline-flex min-w-0 max-w-[18ch] items-center gap-1.5" title={state}>
        <LinearStatusIcon type={project.state?.toLowerCase() ?? null} color={null} />
        <span class="truncate">{state}</span>
      </span>
    {/if}
    {#if progress}
      <span class="shrink-0 whitespace-nowrap">{progress}</span>
    {/if}
    {#if project.lead}
      <span class="inline-flex min-w-0 max-w-[18ch] items-center gap-1.5" title={project.lead}>
        <User class="size-3.5 shrink-0" aria-hidden="true" />
        <span class="truncate">{project.lead}</span>
      </span>
    {/if}
    {#if issues}
      <span class="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap">
        <List class="size-3.5 shrink-0" aria-hidden="true" />
        {issues}
      </span>
    {/if}
    {#if !isPhone.current}
      {@render openLink(REFERENCE_CARD_OPEN_CLASS, "size-3")}
    {/if}
  </div>

  {#if isPhone.current}
    {@render openLink(REFERENCE_CARD_PHONE_OPEN_CLASS, "size-4")}
  {/if}
</div>
