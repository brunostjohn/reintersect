<script lang="ts">
  import type { PageProps } from "./$types";
  import { untrack } from "svelte";
  import { analytics } from "$lib/analytics";
  import { CircleChatViewSlot, useCircleChatSurface } from "$lib/components/circleChat/shell";
  import LegacyConversationPage from "./LegacyConversationPage.svelte";

  const { data }: PageProps = $props();

  const surface = useCircleChatSurface();

  $effect(() => {
    const { teamId } = surface;

    if (surface.state !== "chat" || teamId === undefined) return;

    untrack(() =>
      analytics.capture("circle_chat_conversation_opened", {
        target_circle_id: teamId,
        from: "pane_link",
      }),
    );
  });
</script>

{#if surface.state === "chat"}
  <CircleChatViewSlot />
{:else if surface.state === "legacy"}
  <LegacyConversationPage postId={data.postId} teamSlug={data.teamSlug} />
{/if}
