<script lang="ts">
  import type { Snippet } from "svelte";
  import { useQueryClient } from "@tanstack/svelte-query";
  import { untrack } from "svelte";
  import { availableModelsQueryKey } from "$lib/components/agents/composer/modelQueries";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { provideChatInteraction } from "$lib/components/circleChat/chat/chatInteraction.svelte";
  import { useCircleConnection } from "$lib/components/connect/circleConnection.svelte";
  import { provideCircleWritable } from "$lib/components/connect/circleWritable.svelte";
  import { provideCircleNotificationState } from "$lib/components/teams/circleNotificationState.svelte";
  import ConversationPaneLayout from "./ConversationPaneLayout.svelte";
  import ConversationSidePane from "./ConversationSidePane.svelte";
  import { circleRow, STORY_TEAM } from "./paneStoryViews";

  interface Props {
    conversationId?: string;
    now: number;
    children: Snippet<[(postId: string) => void, string | undefined]>;
  }

  const { conversationId, now, children }: Props = $props();

  const auth = useAuthContext();
  const queryClient = useQueryClient();
  const circleConnection = useCircleConnection(() => STORY_TEAM.id);
  const modelsKey = availableModelsQueryKey(auth.userId);

  provideCircleWritable(() => circleConnection.writable);
  provideCircleNotificationState(() => "relevant");
  queryClient.setQueryDefaults(modelsKey, { staleTime: Number.POSITIVE_INFINITY, retry: false });
  queryClient.setQueryData(modelsKey, { models: [] });

  let openId = $state<string | undefined>(untrack(() => conversationId));

  const chat = provideChatInteraction({
    teamId: () => STORY_TEAM.id,
    teamSlug: () => STORY_TEAM.slug,
    onOpenConversation: (postId) => {
      openId = postId;
    },
  });

  const close = () => {
    openId = undefined;
  };

  const open = (postId: string) => {
    openId = postId;
  };
</script>

<div
  class="h-[760px] min-h-0 overflow-hidden rounded-xl border border-border/70 max-md:h-[85dvh] max-md:rounded-none max-md:border-x-0"
  data-pane-story=""
>
  <ConversationPaneLayout
    content={openId === undefined ? undefined : { kind: "conversation", postId: openId }}
    canClose={() => !(chat.focusing || chat.replyTarget !== null)}
    onclose={close}
  >
    {@render children(open, openId)}

    {#snippet pane(placement, shown, dismiss)}
      {#if shown.kind === "conversation"}
        {@const postId = shown.postId}
        {#key postId}
          <ConversationSidePane
            teamId={STORY_TEAM.id}
            teamSlug={STORY_TEAM.slug}
            {postId}
            circleName={circleRow.name}
            circleEmoji={circleRow.emoji}
            {placement}
            {now}
            onclose={() => dismiss(close)}
            onopen={open}
            onredirect={open}
            onjump={chat.jumpToMessage}
          />
        {/key}
      {/if}
    {/snippet}
  </ConversationPaneLayout>
</div>
