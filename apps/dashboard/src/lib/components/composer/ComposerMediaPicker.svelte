<script lang="ts">
  import type { EmojiPick } from "$lib/customEmoji";
  import type { KlipyGif } from "$lib/gifs/types";
  import { m } from "@reintersect/copy/messages";
  import { Tabs } from "@reintersect/ui";
  import WorkspaceEmojiPicker from "$lib/components/ui/WorkspaceEmojiPicker.svelte";
  import GifPicker from "./GifPicker.svelte";

  interface Props {
    fullWidth?: boolean;
    teamId?: string | null;
    onPick: (pick: EmojiPick) => void;
    onPickGif?: (gif: KlipyGif) => boolean;
  }

  const { fullWidth = false, teamId = null, onPick, onPickGif }: Props = $props();

  const frameClass = $derived(
    `flex h-[24.75rem] max-h-full min-h-0 flex-col ${fullWidth ? "w-full" : "w-[21.5rem]"}`,
  );

  let activeTab = $state("emoji");
</script>

{#snippet emojiPanel()}
  <WorkspaceEmojiPicker {fullWidth} anchoredHeader surface="composer" {teamId} {onPick} />
{/snippet}

{#if onPickGif}
  <Tabs.Root bind:value={activeTab} class={frameClass}>
    <Tabs.List
      class="flex h-10 shrink-0 justify-start items-stretch gap-2 rounded-none border-b bg-transparent p-0 px-2"
      aria-label={m.editor_media_picker_label()}
    >
      <Tabs.Trigger
        value="emoji"
        class="rounded-none border-b-2 border-transparent px-3 data-[state=active]:bg-transparent data-[state=active]:shadow-none text-sm font-medium text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring data-[state=active]:border-foreground data-[state=active]:text-foreground"
        >{m.editor_media_picker_emoji()}</Tabs.Trigger
      >
      <Tabs.Trigger
        value="gif"
        class="rounded-none border-b-2 border-transparent px-3 data-[state=active]:bg-transparent data-[state=active]:shadow-none text-sm font-medium text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring data-[state=active]:border-foreground data-[state=active]:text-foreground"
        >{m.editor_media_picker_gifs()}</Tabs.Trigger
      >
    </Tabs.List>
    <Tabs.Content class="mt-0 min-h-0 flex-1 flex-col data-[state=active]:flex" value="emoji">
      {@render emojiPanel()}
    </Tabs.Content>
    <Tabs.Content class="mt-0 min-h-0 flex-1 flex-col data-[state=active]:flex" value="gif">
      {#if activeTab === "gif"}
        <GifPicker onPick={onPickGif} />
      {/if}
    </Tabs.Content>
  </Tabs.Root>
{:else}
  <div class={frameClass}>{@render emojiPanel()}</div>
{/if}
