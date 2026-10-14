<script lang="ts">
  import type { ActivityCircleView, HeaderSlots } from "./types";
  import { conversationPath } from "@reintersect/effect/schema";
  import { untrack } from "svelte";
  import { goto } from "$app/navigation";
  import { provideChatInteraction } from "$lib/components/circleChat/chat/chatInteraction.svelte";
  import { CircleChatViewSlot } from "$lib/components/circleChat/shell";
  import { useCircleConnection } from "$lib/components/connect/circleConnection.svelte";
  import { provideCircleWritable } from "$lib/components/connect/circleWritable.svelte";
  import { provideCircleNotificationState } from "$lib/components/teams/circleNotificationState.svelte";
  import { useCirclePermissions } from "$lib/hooks/useCirclePermissions.svelte";
  import { useActivityViewing } from "./activityViewing.svelte";

  interface Props {
    circle: ActivityCircleView;
    autofocus: boolean;
    focusRequest: number;
    slots: HeaderSlots;
  }

  const { circle, autofocus, focusRequest, slots }: Props = $props();

  const circleConnection = useCircleConnection(() => circle.id);
  const permissions = useCirclePermissions(() => ({ slug: circle.slug }));
  useActivityViewing(() => ({ kind: "circleChat", teamId: circle.id }));

  provideCircleWritable(() => circleConnection.writable);
  provideCircleNotificationState(() => permissions.member?.notificationMode);
  provideChatInteraction({
    teamId: () => circle.id,
    teamSlug: () => circle.slug,
    onOpenConversation: (postId) => void goto(conversationPath({ teamSlug: circle.slug, postId })),
  });

  let chat = $state<ReturnType<typeof CircleChatViewSlot>>();

  $effect(() => {
    if (focusRequest > 0) chat?.focusComposer();
  });
</script>

<div class="flex h-full min-h-0 w-full flex-col" data-activity-live="chatMessage">
  <header
    class="flex min-h-12 shrink-0 items-center gap-1 border-b border-border/70 bg-background py-2 pe-2 ps-3"
  >
    {@render slots.leading()}
    <div class="flex min-w-0 flex-1 flex-col">
      <h2 class="flex min-w-0 items-center gap-1.5 text-sm font-semibold leading-5 text-foreground">
        <span class="shrink-0" aria-hidden="true">{circle.emoji}</span>
        <span class="min-w-0 truncate">{circle.name}</span>
      </h2>
      {@render slots.reason()}
    </div>
    {@render slots.actions()}
  </header>
  <div class="min-h-0 flex-1">
    <CircleChatViewSlot bind:this={chat} composerAutofocus={untrack(() => autofocus)} />
  </div>
</div>
