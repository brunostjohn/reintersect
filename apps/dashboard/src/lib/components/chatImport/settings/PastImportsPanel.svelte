<script lang="ts">
  import type { PastImportView } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { PROVIDER_GLYPHS } from "$lib/components/chatArchive/archiveProvider";
  import ImportsPanel from "./ImportsPanel.svelte";

  interface Props {
    imports: ReadonlyArray<PastImportView>;
  }

  const { imports }: Props = $props();
</script>

<ImportsPanel id="settings-imports-past" title={m.settings_imports_past_heading()}>
  <ul class="flex flex-col divide-y divide-border/70">
    {#each imports as pastImport (pastImport.id)}
      {@const Glyph = PROVIDER_GLYPHS[pastImport.provider]}
      <li class="flex items-center gap-3 px-4 py-3 sm:px-5">
        <Glyph class="size-4 shrink-0 text-muted-foreground" />
        <div class="flex min-w-0 flex-1 flex-col">
          <p class="truncate text-[13px] font-medium">
            <span class="sr-only">
              {m.settings_imports_latest_heading({ provider: pastImport.provider })}
            </span>
            {pastImport.name}
          </p>
          <p class="text-pretty text-[12px] text-muted-foreground">{pastImport.meta}</p>
        </div>
        <div class="flex shrink-0 flex-col items-end text-[12px] tabular-nums">
          <span>{pastImport.status}</span>
          {#if pastImport.messages}
            <span class="text-muted-foreground">{pastImport.messages}</span>
          {/if}
        </div>
      </li>
    {/each}
  </ul>
</ImportsPanel>
