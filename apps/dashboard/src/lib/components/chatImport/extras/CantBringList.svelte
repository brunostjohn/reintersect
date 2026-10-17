<script lang="ts">
  import type { ChatImportProvider } from "$lib/components/chatImport/types";
  import Lock from "@lucide/svelte/icons/lock";
  import { cn } from "@reintersect/ui/utils";
  import { DISCORD_KEEPS_BACK_LINES, KEEPS_BACK_HEADINGS, keepsBackLines } from "./extrasCopy";

  interface Props {
    provider: ChatImportProvider;
    huddleTranscriptCount?: number;
    groupDmCount?: number;
    class?: string;
  }

  const {
    provider,
    huddleTranscriptCount = 0,
    groupDmCount = 0,
    class: className,
  }: Props = $props();

  const lines = $derived(
    provider === "discord"
      ? DISCORD_KEEPS_BACK_LINES
      : keepsBackLines({ huddleTranscriptCount, groupDmCount }),
  );
</script>

<section
  class={cn(
    "flex flex-col gap-2.5 rounded-xl border border-border px-4 py-3.5 text-foreground sm:px-5",
    className,
  )}
  aria-labelledby="slack-keeps-back-heading"
>
  <h3 id="slack-keeps-back-heading" class="flex items-center gap-2 text-sm font-medium">
    <Lock class="size-3.5 shrink-0" aria-hidden="true" />
    {KEEPS_BACK_HEADINGS[provider]}
  </h3>
  <ul
    class="flex list-disc flex-col gap-1.5 pl-4 text-pretty text-[13px] leading-5 marker:text-muted-foreground"
  >
    {#each lines as line (line)}
      <li>{line}</li>
    {/each}
  </ul>
</section>
