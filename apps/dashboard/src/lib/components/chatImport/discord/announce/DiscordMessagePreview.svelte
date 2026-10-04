<script lang="ts">
  import type { DiscordAnnounceChannelRow } from "./types";
  import ExternalLink from "@lucide/svelte/icons/external-link";
  import { m } from "@reintersect/copy/messages";
  import { ReintersectMarkAvatar } from "@reintersect/ui";
  import ChannelPreviewFrame from "$lib/components/chatImport/announce/preview/ChannelPreviewFrame.svelte";

  interface Props {
    text: string;
    channel?: DiscordAnnounceChannelRow;
  }

  const { text, channel }: Props = $props();
</script>

<ChannelPreviewFrame
  provider="discord"
  caption={m.chat_import_announce_preview_label()}
  channelName={channel?.name}
  announcementChannel={channel?.kind === "announcement"}
>
  <div class="flex gap-4 px-4 pt-3 pb-4">
    <ReintersectMarkAvatar class="mt-0.5 size-10 bg-[#9068F7] text-white" />
    <div class="min-w-0 flex-1 leading-[1.375]">
      <p class="flex min-w-0 items-center gap-1.5">
        <span class="truncate text-base font-medium text-zinc-50">
          {m.chat_import_announce_app_name()}
        </span>
        <span
          class="shrink-0 rounded-[4px] bg-zinc-600 px-1 text-[10px] font-semibold uppercase leading-[15px] tracking-[0.02em] text-zinc-50"
        >
          {m.chat_import_announce_app_tag()}
        </span>
      </p>
      {#if text.length > 0}
        <p class="mt-0.5 whitespace-pre-wrap text-base text-zinc-200 [overflow-wrap:anywhere]">
          {text}
        </p>
      {/if}
      <span
        class="mt-2 inline-flex h-8 max-w-full items-center gap-2 rounded-lg bg-zinc-700 px-4 text-sm font-medium text-zinc-50"
      >
        <span class="truncate">{m.chat_import_discord_join_button()}</span>
        <ExternalLink class="size-4 shrink-0 text-zinc-300" aria-hidden="true" />
      </span>
    </div>
  </div>
</ChannelPreviewFrame>
