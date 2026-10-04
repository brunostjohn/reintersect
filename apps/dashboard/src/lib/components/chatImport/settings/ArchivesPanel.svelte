<script lang="ts">
  import type { ChatImportProvider } from "$lib/components/chatImport/types";
  import type { ArchiveCircleLink } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { Array } from "effect";
  import { analytics } from "$lib/analytics";
  import { chatArchivePath, PROVIDER_GLYPHS } from "$lib/components/chatArchive/archiveProvider";
  import ImportsPanel from "./ImportsPanel.svelte";
  import { archivesCopy } from "./providerCopy";

  interface Props {
    circles: ReadonlyArray<ArchiveCircleLink>;
  }

  const { circles }: Props = $props();

  const copy = $derived(archivesCopy(Array.map(circles, ({ provider }) => provider)));

  const openArchive = (provider: ChatImportProvider) =>
    analytics.capture("import_archive_opened", { provider, source: "settings" });
</script>

<ImportsPanel id="settings-imports-archives" title={copy.title} description={copy.description}>
  <ul class="flex flex-col divide-y divide-border/70">
    {#each circles as circle (circle.key)}
      {@const Glyph = PROVIDER_GLYPHS[circle.provider]}
      <li>
        <a
          href={chatArchivePath(circle.slug, circle.provider)}
          class="flex min-w-0 items-center gap-2.5 px-4 py-3 text-[13px] transition-colors hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none sm:px-5"
          onclick={() => openArchive(circle.provider)}
        >
          <span aria-hidden="true">{circle.emoji}</span>
          <span class="min-w-0 flex-1 truncate font-medium">{circle.name}</span>
          <span class="sr-only">{m.chat_archive_entry_name({ provider: circle.provider })}</span>
          <Glyph class="size-3.5 shrink-0 text-muted-foreground" />
        </a>
      </li>
    {/each}
  </ul>
</ImportsPanel>
