<script lang="ts">
  import { cn } from "@reintersect/ui/utils";
  import { queries } from "@reintersect/zero";
  import { Array } from "effect";
  import { useDiscordImportFlag } from "$lib/components/chatImport/useDiscordImportFlag.svelte";
  import { useSlackImportFlag } from "$lib/components/chatImport/useSlackImportFlag.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import ChatArchiveEntry from "./ChatArchiveEntry.svelte";

  interface Props {
    slug: string;
    placement?: "sidebar" | "inline";
    class?: string;
  }

  const { slug, placement = "inline", class: className }: Props = $props();

  const slackFlag = useSlackImportFlag();
  const discordFlag = useDiscordImportFlag();

  const slackChannelsQuery = useZeroQuery(() =>
    slackFlag.flagValue
      ? queries.chatArchive.circleChannels({ circleSlug: slug, provider: "slack" })
      : undefined,
  );
  const discordChannelsQuery = useZeroQuery(() =>
    discordFlag.flagValue
      ? queries.chatArchive.circleChannels({ circleSlug: slug, provider: "discord" })
      : undefined,
  );

  const archives = $derived(
    Array.filter(
      [
        { provider: "slack" as const, channels: slackChannelsQuery.current ?? [] },
        { provider: "discord" as const, channels: discordChannelsQuery.current ?? [] },
      ],
      ({ channels }) => channels.some((channel) => channel.messagesImported > 0),
    ),
  );
</script>

{#if archives.length > 0}
  <div
    class={cn(
      placement === "sidebar" ? "flex flex-col gap-1" : "flex flex-wrap gap-x-4",
      className,
    )}
  >
    {#each archives as archive (archive.provider)}
      <ChatArchiveEntry
        {slug}
        provider={archive.provider}
        channels={archive.channels}
        {placement}
      />
    {/each}
  </div>
{/if}
