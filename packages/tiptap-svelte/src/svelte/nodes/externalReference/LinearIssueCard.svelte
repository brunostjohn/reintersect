<script lang="ts">
  import type { LinearReferenceDetails } from "@reintersect/effect/schema";
  import ArrowUpRight from "@lucide/svelte/icons/arrow-up-right";
  import { m } from "@reintersect/copy/messages";
  import { useIsPhone } from "@reintersect/ui/isMobile";
  import { useTimestamp } from "@reintersect/ui/useTimestamp";
  import PreviewExcerpt from "#svelte/preview/PreviewExcerpt.svelte";
  import LinearIcon from "./LinearIcon.svelte";
  import LinearPriorityIcon from "./LinearPriorityIcon.svelte";
  import LinearStatusIcon from "./LinearStatusIcon.svelte";
  import { linearDescriptionDocument } from "./linearDescription";
  import {
    REFERENCE_CARD_OPEN_CLASS,
    REFERENCE_CARD_PHONE_OPEN_CLASS,
    REFERENCE_CARD_SEGMENT_CLASS,
  } from "./visual";

  interface Props {
    issue: LinearReferenceDetails;
  }

  const { issue }: Props = $props();

  const isPhone = useIsPhone();
  const timestamp = useTimestamp(() => ({ time: new Date(issue.updatedAt ?? 0), live: false }));
  const description = $derived(
    issue.description ? linearDescriptionDocument(issue.description) : null,
  );
  const hasPriority = $derived(issue.priorityValue !== null && issue.priorityValue > 0);
</script>

{#snippet openLink(cls: string, size: string)}
  <a href={issue.url} target="_blank" rel="noopener noreferrer" class={cls}>
    {m.editor_references_linear_open()} <ArrowUpRight class={size} aria-hidden="true" />
  </a>
{/snippet}

<div class="flex flex-col gap-2.5 px-4 pb-3 pt-3.5">
  <div class="flex items-center gap-1.5 text-xs text-muted-foreground">
    <a
      href={issue.url}
      target="_blank"
      rel="noopener noreferrer"
      class="flex min-w-0 items-center gap-1.5 {REFERENCE_CARD_SEGMENT_CLASS}"
    >
      <span class="flex shrink-0 [&>svg]:size-3"><LinearIcon /></span>
      <span class="whitespace-nowrap font-medium">{issue.identifier}</span>
      {#if issue.teamName}
        <span class="min-w-0 truncate">{issue.teamName}</span>
      {/if}
    </a>
    {#if issue.updatedAt}
      <span class="ml-auto shrink-0 whitespace-nowrap text-muted-foreground/70"
        >{m.common_status_updated_at({ time: timestamp.time })}</span
      >
    {/if}
  </div>

  <a
    href={issue.url}
    target="_blank"
    rel="noopener noreferrer"
    class="block {REFERENCE_CARD_SEGMENT_CLASS}"
  >
    <p class="line-clamp-2 text-[15px] font-medium leading-[1.3] text-foreground">{issue.title}</p>
    {#if description}
      <PreviewExcerpt
        content={description}
        class="mt-1.5 text-[13px] leading-[1.5] text-muted-foreground"
      />
    {/if}
  </a>

  <div class="flex flex-wrap items-center gap-x-[7px] gap-y-1 text-xs text-muted-foreground/80">
    {#if issue.status}
      <span class="inline-flex min-w-0 max-w-[18ch] items-center gap-1.5" title={issue.status}>
        <LinearStatusIcon type={issue.statusType} color={issue.statusColor} />
        <span class="truncate">{issue.status}</span>
      </span>
    {/if}
    {#if hasPriority}
      <span class="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap">
        <LinearPriorityIcon priority={issue.priorityValue} />
        {issue.priority}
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
