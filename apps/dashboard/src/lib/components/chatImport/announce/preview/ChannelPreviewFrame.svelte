<script module lang="ts">
  import type { ChatImportProvider } from "$lib/components/chatImport/types";

  interface PreviewTone {
    readonly surface: string;
    readonly header: string;
    readonly glyph: string;
  }

  const TONES: Record<ChatImportProvider, PreviewTone> = {
    discord: {
      surface: "border-zinc-800 bg-zinc-800 text-zinc-100 dark:border-zinc-700/70",
      header: "border-black/30 text-zinc-50",
      glyph: "text-zinc-400",
    },
    slack: {
      surface: "border-border/70 bg-background text-foreground",
      header: "border-border/70 text-foreground",
      glyph: "text-muted-foreground",
    },
  };
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import Hash from "@lucide/svelte/icons/hash";
  import Megaphone from "@lucide/svelte/icons/megaphone";

  interface Props {
    provider: ChatImportProvider;
    caption: string;
    channelName?: string;
    announcementChannel?: boolean;
    children: Snippet;
  }

  const { provider, caption, channelName, announcementChannel = false, children }: Props = $props();

  const captionId = $props.id();
  const tone = $derived(TONES[provider]);
</script>

<figure class="flex min-w-0 flex-col gap-1.5" data-provider={provider} aria-labelledby={captionId}>
  <figcaption id={captionId} class="text-[13px] font-medium">{caption}</figcaption>
  <div class={["overflow-hidden rounded-xl border", tone.surface]}>
    {#if channelName}
      <div
        class={["flex h-10 items-center gap-1.5 border-b px-4 text-sm font-semibold", tone.header]}
      >
        {#if announcementChannel}
          <Megaphone class={["size-4 shrink-0", tone.glyph]} aria-hidden="true" />
        {:else}
          <Hash class={["size-4 shrink-0", tone.glyph]} aria-hidden="true" />
        {/if}
        <span class="truncate">{channelName}</span>
      </div>
    {/if}
    {@render children()}
  </div>
</figure>
