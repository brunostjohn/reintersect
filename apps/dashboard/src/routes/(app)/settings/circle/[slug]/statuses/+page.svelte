<script lang="ts">
  import type { PageProps } from "./$types";
  import { m } from "@reintersect/copy/messages";
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import {
    CircleStatusesSettings,
    useCircleChatSettings,
  } from "$lib/components/circleChat/settings";
  import { CircleSettingsSkeleton } from "$lib/components/ui/settings/parts/circle";
  import { useTitle } from "$lib/hooks";

  const { data }: PageProps = $props();

  const circleChat = useCircleChatSettings(() => data.slug);

  useTitle((titleStore) => {
    titleStore.title = m.circle_chat_settings_statuses_page_title();
  });

  $effect(() => {
    if (circleChat.state === "chat" || circleChat.state === "pending") return;

    void goto(`/settings/circle/${data.slug}`, { replaceState: true, state: { ...page.state } });
  });
</script>

{#if circleChat.state === "chat"}
  <CircleStatusesSettings slug={data.slug} />
{:else if circleChat.state === "pending"}
  <CircleSettingsSkeleton variant="statuses" />
{/if}
