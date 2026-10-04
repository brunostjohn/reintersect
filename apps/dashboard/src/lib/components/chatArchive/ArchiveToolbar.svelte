<script lang="ts">
  import type { Snippet } from "svelte";
  import type { ChatImportProvider } from "$lib/components/chatImport/types";
  import { m } from "@reintersect/copy/messages";
  import { ToggleGroup } from "@reintersect/ui";
  import JumpToDate from "./JumpToDate.svelte";

  interface ArchiveChannel {
    sourceChannelId: string;
    name: string;
  }

  interface Props {
    circleSlug: string;
    provider: ChatImportProvider;
    channels: ReadonlyArray<ArchiveChannel>;
    selectedChannelIds: string[];
    sourceChannelIds: ReadonlyArray<string> | undefined;
    windowStart: number;
    windowEnd: number;
    children?: Snippet;
  }

  let {
    circleSlug,
    provider,
    channels,
    selectedChannelIds = $bindable(),
    sourceChannelIds,
    windowStart,
    windowEnd,
    children,
  }: Props = $props();
</script>

<div class="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 sm:flex-nowrap">
  <div class="min-w-0 flex-1">
    {@render children?.()}
  </div>

  {#if channels.length > 1}
    <div
      class="order-last w-full overflow-x-auto sm:order-none sm:w-auto sm:min-w-0 sm:max-w-[60%]"
    >
      <ToggleGroup.Root
        type="multiple"
        variant="outline"
        size="sm"
        bind:value={selectedChannelIds}
        aria-label={m.chat_archive_filter_by_channel()}
        class="flex w-max gap-1"
      >
        {#each channels as channel (channel.sourceChannelId)}
          <ToggleGroup.Item
            value={channel.sourceChannelId}
            class="h-8 rounded-md px-2.5 text-[13px] data-[state=on]:bg-muted"
          >
            #{channel.name}
          </ToggleGroup.Item>
        {/each}
      </ToggleGroup.Root>
    </div>
  {/if}

  <JumpToDate {circleSlug} {provider} {sourceChannelIds} {windowStart} {windowEnd} />
</div>
