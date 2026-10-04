<script lang="ts">
  import { queries } from "@reintersect/zero";
  import { useDiscordImportFlag } from "$lib/components/chatImport/useDiscordImportFlag.svelte";
  import { useSlackImportFlag } from "$lib/components/chatImport/useSlackImportFlag.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { chatArchiveMessagePath } from "./archiveProvider";
  import ImportOriginLine from "./ImportOriginLine.svelte";

  interface Props {
    postId: string;
    teamSlug: string;
  }

  const { postId, teamSlug }: Props = $props();

  const slackFlag = useSlackImportFlag();
  const discordFlag = useDiscordImportFlag();

  const originQuery = useZeroQuery(() =>
    slackFlag.flagValue || discordFlag.flagValue
      ? queries.chatArchive.originForPost({ postId })
      : undefined,
  );
  const origin = $derived(originQuery.current);
</script>

{#if origin}
  <ImportOriginLine
    provider={origin.provider}
    channelName={origin.sourceChannelName}
    href={chatArchiveMessagePath({
      slug: teamSlug,
      provider: origin.provider,
      messageId: origin.id,
    })}
  />
{/if}
