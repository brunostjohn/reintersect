<script lang="ts">
  import type { ActivityCircleView, HeaderSlots } from "./types";
  import { chatMessagePath, conversationPath } from "@reintersect/effect/schema";
  import { untrack } from "svelte";
  import { goto } from "$app/navigation";
  import { provideChatInteraction } from "$lib/components/circleChat/chat/chatInteraction.svelte";
  import { ConversationSidePane } from "$lib/components/circleChat/pane";
  import { useCircleConnection } from "$lib/components/connect/circleConnection.svelte";
  import { provideCircleWritable } from "$lib/components/connect/circleWritable.svelte";
  import { provideCircleNotificationState } from "$lib/components/teams/circleNotificationState.svelte";
  import { useCirclePermissions } from "$lib/hooks/useCirclePermissions.svelte";

  interface Props {
    circle: ActivityCircleView;
    postId: string;
    autofocus: boolean;
    focusRequest: number;
    slots: HeaderSlots;
    onclose: () => void;
  }

  const { circle, postId, autofocus, focusRequest, slots, onclose }: Props = $props();

  const circleConnection = useCircleConnection(() => circle.id);
  const permissions = useCirclePermissions(() => ({ slug: circle.slug }));

  provideCircleWritable(() => circleConnection.writable);
  provideCircleNotificationState(() => permissions.member?.notificationMode);

  const openConversation = (id: string) =>
    void goto(conversationPath({ teamSlug: circle.slug, postId: id }));

  provideChatInteraction({
    teamId: () => circle.id,
    teamSlug: () => circle.slug,
    onOpenConversation: openConversation,
  });

  let pane = $state<ReturnType<typeof ConversationSidePane>>();

  $effect(() => {
    if (focusRequest > 0) pane?.focusComposer();
  });
</script>

<div class="flex h-full min-h-0 w-full" data-activity-live="conversation">
  <ConversationSidePane
    bind:this={pane}
    teamId={circle.id}
    teamSlug={circle.slug}
    {postId}
    circleName={circle.name}
    circleEmoji={circle.emoji}
    placement="side"
    {onclose}
    onopen={openConversation}
    onredirect={openConversation}
    onjump={(messageId) => void goto(chatMessagePath({ teamSlug: circle.slug, messageId }))}
    reason={slots.reason}
    actions={slots.actions}
    leading={slots.leading}
    closable={false}
    composerAutofocus={untrack(() => autofocus)}
  />
</div>
