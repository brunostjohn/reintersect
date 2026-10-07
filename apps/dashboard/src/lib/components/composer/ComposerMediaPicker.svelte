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

  let activeTab = $state("emoji");
</script>

<Tabs.Root
  bind:value={activeTab}
  class={`flex h-[24.75rem] max-h-full min-h-0 flex-col ${fullWidth ? "w-full" : "w-[21.5rem]"}`}
>
  <Tabs.List
    class="flex h-10 shrink-0 justify-start items-stretch gap-2 rounded-none border-b bg-transparent p-0 px-2"
    aria-label={m.editor_media_picker_label()}
  >
    <Tabs.Trigger
      value="emoji"
      class="rounded-none border-b-2 border-transparent px-3 data-[state=active]:bg-transparent data-[state=active]:shadow-none text-sm font-medium text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring data-[state=active]:border-foreground data-[state=active]:text-foreground"
      >{m.editor_media_picker_emoji()}</Tabs.Trigger
    >
    {#if onPickGif}
      <Tabs.Trigger
        value="gif"
        class="rounded-none border-b-2 border-transparent px-3 data-[state=active]:bg-transparent data-[state=active]:shadow-none text-sm font-medium text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring data-[state=active]:border-foreground data-[state=active]:text-foreground"
        >{m.editor_media_picker_gifs()}</Tabs.Trigger
      >
    {/if}
  </Tabs.List>
  <Tabs.Content class="mt-0 min-h-0 flex-1 flex-col data-[state=active]:flex" value="emoji">
    <WorkspaceEmojiPicker {fullWidth} anchoredHeader surface="composer" {teamId} {onPick} />
  </Tabs.Content>
  {#if onPickGif}
    <Tabs.Content class="mt-0 min-h-0 flex-1 flex-col data-[state=active]:flex" value="gif">
      {#if activeTab === "gif"}
        <GifPicker onPick={onPickGif} />
      {/if}
    </Tabs.Content>
  {/if}
</Tabs.Root>
