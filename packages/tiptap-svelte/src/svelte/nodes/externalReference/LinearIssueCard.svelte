<script lang="ts">
  import type { ExternalReferenceDetails } from "@reintersect/effect/schema";
  import ArrowUpRight from "@lucide/svelte/icons/arrow-up-right";
  import { useIsPhone, useTimestamp } from "@reintersect/ui";
  import PreviewExcerpt from "#svelte/preview/PreviewExcerpt.svelte";
  import LinearIcon from "./LinearIcon.svelte";
  import LinearPriorityIcon from "./LinearPriorityIcon.svelte";
  import LinearStatusIcon from "./LinearStatusIcon.svelte";
  import { linearDescriptionDocument } from "./linearDescription";

  interface Props {
    issue: ExternalReferenceDetails;
  }

  const { issue }: Props = $props();

  const isPhone = useIsPhone();
  const timestamp = useTimestamp(() => ({ time: new Date(issue.updatedAt ?? 0), live: false }));
  const description = $derived(
    issue.description ? linearDescriptionDocument(issue.description) : null,
  );
  const hasPriority = $derived(issue.priorityValue !== null && issue.priorityValue > 0);
  const SEGMENT_CLASS =
    "-mx-1.5 -my-1 rounded-md px-1.5 py-1 no-underline transition-colors hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none";
</script>

<div class="flex flex-col gap-2.5 px-4 pb-3 pt-3.5">
  <div class="flex items-center gap-1.5 text-xs text-muted-foreground">
    <a
      href={issue.url}
      target="_blank"
      rel="noopener noreferrer"
      class="flex min-w-0 items-center gap-1.5 {SEGMENT_CLASS}"
    >
      <span class="flex shrink-0 [&>svg]:size-3"><LinearIcon /></span>
      <span class="whitespace-nowrap font-medium">{issue.identifier}</span>
      {#if issue.teamName}
        <span class="min-w-0 truncate">{issue.teamName}</span>
      {/if}
    </a>
    {#if issue.updatedAt}
      <span class="ml-auto shrink-0 whitespace-nowrap text-muted-foreground/70"
        >Updated {timestamp.time}</span
      >
    {/if}
  </div>

  <a href={issue.url} target="_blank" rel="noopener noreferrer" class="block {SEGMENT_CLASS}">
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
      <a
        href={issue.url}
        target="_blank"
        rel="noopener noreferrer"
        class="-mr-1.5 ml-auto inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-1 text-muted-foreground no-underline transition-colors hover:bg-muted/60 hover:text-foreground focus-visible:bg-muted/60 focus-visible:outline-none"
      >
        Open in Linear <ArrowUpRight class="size-3" aria-hidden="true" />
      </a>
    {/if}
  </div>

  {#if isPhone.current}
    <a
      href={issue.url}
      target="_blank"
      rel="noopener noreferrer"
      class="mt-1 flex min-h-11 w-full items-center justify-center gap-1.5 rounded-lg bg-brand-600 px-4 text-sm font-medium text-white no-underline transition-colors hover:bg-brand-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2"
    >
      Open in Linear <ArrowUpRight class="size-4" aria-hidden="true" />
    </a>
  {/if}
</div>
