<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { ReintersectMarkAvatar } from "@reintersect/ui";
  import ChannelPreviewFrame from "./ChannelPreviewFrame.svelte";

  interface Props {
    text: string;
    inviteUrl: string;
    channelName?: string;
  }

  const { text, inviteUrl, channelName }: Props = $props();
</script>

<ChannelPreviewFrame
  provider="slack"
  caption={m.chat_import_announce_message_label()}
  {channelName}
>
  <div class="flex gap-2 px-4 py-3">
    <ReintersectMarkAvatar class="mt-0.5 size-9 rounded-lg bg-[#9068F7] text-white" />
    <div class="min-w-0 flex-1 text-[15px] leading-[1.46]">
      <p class="flex min-w-0 items-center gap-1">
        <span class="truncate font-bold">{m.chat_import_announce_app_name()}</span>
        <span
          class="shrink-0 rounded-[3px] bg-muted px-[3px] text-[10px] font-bold uppercase leading-[14px] tracking-[0.02em] text-muted-foreground"
        >
          {m.chat_import_announce_app_tag()}
        </span>
      </p>
      <p class="whitespace-pre-wrap text-pretty [overflow-wrap:anywhere]">{text}</p>
      <p class="mt-[1.46em] text-sky-700 [overflow-wrap:anywhere] dark:text-sky-400">{inviteUrl}</p>
    </div>
  </div>
</ChannelPreviewFrame>
