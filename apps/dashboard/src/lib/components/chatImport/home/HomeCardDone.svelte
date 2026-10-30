<script lang="ts">
  import type { ArchiveCircle, HomeCardDoneView } from "./types";
  import BookUser from "@lucide/svelte/icons/book-user";
  import { m } from "@reintersect/copy/messages";
  import { resolve } from "$app/paths";
  import { analytics } from "$lib/analytics";
  import { chatArchivePath, PROVIDER_GLYPHS } from "$lib/components/chatArchive/archiveProvider";
  import {
    directMessagesLine,
    doneSummaryLine,
    emojiSkippedLine,
    memoriesLine,
    rememberingLine,
  } from "./doneCopy";
  import { HOME_CARD_LABELS } from "./homeCopy";

  interface Props {
    view: HomeCardDoneView;
    circles: ReadonlyArray<ArchiveCircle>;
    passportEligible: boolean;
  }

  const { view, circles, passportEligible }: Props = $props();

  const CHIP_CLASS =
    "inline-flex h-7 max-w-full items-center gap-1.5 rounded-md border border-border/70 bg-muted/50 px-2 text-[12px] transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

  const summaryLine = $derived(doneSummaryLine(view));
  const Glyph = $derived(PROVIDER_GLYPHS[view.provider]);

  const openArchive = () =>
    analytics.capture("import_archive_opened", { provider: view.provider, source: "home_card" });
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
      <p class="text-muted-foreground">{m.chat_import_done_files({ count: view.files })}</p>
    {/if}
    {#if view.memories > 0}
      <p class="text-muted-foreground">{memoriesLine(view.memories)}</p>
    {/if}
    {#if view.remembering}
      <p class="text-muted-foreground">{rememberingLine(view.remembering)}</p>
    {/if}
    {#if view.customEmojiSkipped > 0}
      <p class="text-muted-foreground">{emojiSkippedLine(view.customEmojiSkipped)}</p>
    {/if}
  </div>

  {#if circles.length > 0}
    <ul class="flex flex-wrap gap-2" aria-label={HOME_CARD_LABELS[view.provider].archives}>
      {#each circles as circle (circle.id)}
        <li class="min-w-0">
          <a
            href={chatArchivePath(circle.slug, view.provider)}
            class={CHIP_CLASS}
            onclick={openArchive}
          >
            <span aria-hidden="true">{circle.emoji}</span>
            <span class="min-w-0 truncate">{circle.name}</span>
            <Glyph class="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          </a>
        </li>
      {/each}
    </ul>
  {/if}

  {#if passportEligible}
    <div class="flex flex-wrap items-center gap-x-3 gap-y-2">
      <p class="text-[13px] leading-5">{m.passport_reveal_line()}</p>
      <a href={`${resolve("/passport")}?from=import`} class={CHIP_CLASS}>
        <BookUser class="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span class="min-w-0 truncate">{m.passport_entry_open()}</span>
      </a>
    </div>
  {/if}
</div>
