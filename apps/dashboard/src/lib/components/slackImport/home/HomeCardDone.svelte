<script lang="ts">
  import type { ArchiveCircle, HomeCardDoneView } from "./types";
  import Archive from "@lucide/svelte/icons/archive";
  import { m } from "@reintersect/copy/messages";
  import { resolve } from "$app/paths";
  import { analytics } from "$lib/analytics";
  import {
    directMessagesLine,
    doneSummaryLine,
    emojiSkippedLine,
    memoriesLine,
  } from "$lib/components/slackImport/copy";

  interface Props {
    view: HomeCardDoneView;
    circles: ReadonlyArray<ArchiveCircle>;
  }

  const { view, circles }: Props = $props();

  const summaryLine = $derived(doneSummaryLine(view));

  const openArchive = () => analytics.capture("slack_archive_opened", { source: "home_card" });
</script>

<div class="flex flex-col gap-4">
  <div class="flex flex-col gap-1 text-[13px] leading-5 tabular-nums">
    {#if summaryLine}
      <p>{summaryLine}</p>
    {/if}
    {#if view.dmMessages > 0}
      <p>{directMessagesLine(view)}</p>
    {/if}
    {#if view.files > 0}
      <p class="text-muted-foreground">{m.slack_import_done_files({ count: view.files })}</p>
    {/if}
    {#if view.memories > 0}
      <p class="text-muted-foreground">{memoriesLine(view.memories)}</p>
    {/if}
    {#if view.customEmojiSkipped > 0}
      <p class="text-muted-foreground">{emojiSkippedLine(view.customEmojiSkipped)}</p>
    {/if}
  </div>

  {#if circles.length > 0}
    <ul class="flex flex-wrap gap-2" aria-label={m.slack_import_done_archives_label()}>
      {#each circles as circle (circle.id)}
        <li class="min-w-0">
          <a
            href={resolve("/(app)/circles/[slug]/slack", { slug: circle.slug })}
            class="inline-flex h-7 max-w-full items-center gap-1.5 rounded-md border border-border/70 bg-muted/50 px-2 text-[12px] transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            onclick={openArchive}
          >
            <span aria-hidden="true">{circle.emoji}</span>
            <span class="min-w-0 truncate">{circle.name}</span>
            <Archive class="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          </a>
        </li>
      {/each}
    </ul>
  {/if}
</div>
