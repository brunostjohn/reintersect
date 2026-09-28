<script lang="ts">
  import type { ArchiveCircleLink } from "./types";
  import Archive from "@lucide/svelte/icons/archive";
  import { m } from "@reintersect/copy/messages";
  import { resolve } from "$app/paths";
  import { analytics } from "$lib/analytics";
  import ImportsPanel from "./ImportsPanel.svelte";

  interface Props {
    circles: ReadonlyArray<ArchiveCircleLink>;
  }

  const { circles }: Props = $props();

  const openArchive = () => analytics.capture("slack_archive_opened", { source: "settings" });
</script>

<ImportsPanel
  id="settings-imports-archives"
  title={m.slack_import_done_archives_label()}
  description={m.settings_imports_archives_description()}
>
  <ul class="flex flex-col divide-y divide-border/70">
    {#each circles as circle (circle.id)}
      <li>
        <a
          href={resolve("/(app)/circles/[slug]/slack", { slug: circle.slug })}
          class="flex min-w-0 items-center gap-2.5 px-4 py-3 text-[13px] transition-colors hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none sm:px-5"
          onclick={openArchive}
        >
          <span aria-hidden="true">{circle.emoji}</span>
          <span class="min-w-0 flex-1 truncate font-medium">{circle.name}</span>
          <Archive class="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
        </a>
      </li>
    {/each}
  </ul>
</ImportsPanel>
