<script lang="ts">
  import type { ConversationSpec } from "$lib/components/circleChat/pane/paneStoryFixtures";
  import type { HeaderSlots } from "./types";
  import { formatReplyPermalinkHash } from "@reintersect/effect/schema";
  import { useQueryClient } from "@tanstack/svelte-query";
  import { untrack } from "svelte";
  import { availableModelsQueryKey } from "$lib/components/agents/composer/modelQueries";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { provideChatInteraction } from "$lib/components/circleChat/chat/chatInteraction.svelte";
  import ConversationSidePane from "$lib/components/circleChat/pane/ConversationSidePane.svelte";
  import { commentIdOf } from "$lib/components/circleChat/pane/paneStoryFixtures";
  import { STORY_NOW } from "$lib/components/circleChat/pane/paneStorySpecs";
  import { circleRow, STORY_TEAM } from "$lib/components/circleChat/pane/paneStoryViews";
  import { useCircleConnection } from "$lib/components/connect/circleConnection.svelte";
  import { provideCircleWritable } from "$lib/components/connect/circleWritable.svelte";
  import { provideCircleNotificationState } from "$lib/components/teams/circleNotificationState.svelte";
  import { postIdOf } from "$lib/story/chatPlayground/chatRowFixtures";
  import { landOn } from "./storyLanding";

  interface Props {
    spec: ConversationSpec;
    messageId: string;
    autofocus: boolean;
    focusRequest: number;
    slots: HeaderSlots;
    onclose: () => void;
  }

  const { spec, messageId, autofocus, focusRequest, slots, onclose }: Props = $props();

  const auth = useAuthContext();
  const queryClient = useQueryClient();
  const circleConnection = useCircleConnection(() => STORY_TEAM.id);
  const modelsKey = availableModelsQueryKey(auth.userId);

  provideCircleWritable(() => circleConnection.writable);
  provideCircleNotificationState(() => "relevant");
  queryClient.setQueryDefaults(modelsKey, { staleTime: "static", retry: false });
  queryClient.setQueryData(modelsKey, { models: [] });

  const chat = provideChatInteraction({
    teamId: () => STORY_TEAM.id,
    teamSlug: () => STORY_TEAM.slug,
  });

  let pane = $state<ReturnType<typeof ConversationSidePane>>();

  const leave = landOn(
    untrack(() => formatReplyPermalinkHash({ replyId: commentIdOf(spec.script, messageId) })),
  );

  $effect(() => leave);

  $effect(() => {
    if (focusRequest > 0) pane?.focusComposer();
  });
</script>

<div class="flex h-full min-h-0 w-full" data-activity-live="conversation">
  <ConversationSidePane
    bind:this={pane}
    teamId={STORY_TEAM.id}
    teamSlug={STORY_TEAM.slug}
    postId={postIdOf(spec.key)}
    circleName={circleRow.name}
    circleEmoji={circleRow.emoji}
    placement="side"
    now={STORY_NOW}
    {onclose}
    onopen={() => undefined}
    onredirect={() => undefined}
    onjump={chat.jumpToMessage}
    reason={slots.reason}
    actions={slots.actions}
    leading={slots.leading}
    closable={false}
    composerAutofocus={untrack(() => autofocus)}
  />
</div>
