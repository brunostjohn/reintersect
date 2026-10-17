<script module lang="ts">
  import type { AppInvocationRow } from "$lib/components/circleChat/apps/invocations/types";
  import type { ChatPromise } from "$lib/components/dms/promises/promises";

  const NO_PROMISES: ReadonlyArray<ChatPromise> = [];

  const NO_INVOCATIONS: ReadonlyArray<AppInvocationRow> = [];
</script>

<script lang="ts">
  import { cn } from "@reintersect/ui/utils";
  import { Option } from "effect";
  import AppInvocationNoticeCard from "$lib/components/circleChat/apps/invocations/AppInvocationNoticeCard.svelte";
  import { useAppInvocationActions } from "$lib/components/circleChat/apps/invocations/appInvocationActions.svelte";
  import { invocationNoticeOf } from "$lib/components/circleChat/apps/invocations/invocationPresentation";
  import { useChatInteraction } from "$lib/components/circleChat/chat/chatInteraction.svelte";
  import FollowUpMarker from "$lib/components/dms/followUps/FollowUpMarker.svelte";
  import PromiseChip from "$lib/components/dms/promises/PromiseChip.svelte";
  import { useChatExtras } from "./chatExtras.svelte";

  interface Props {
    messageId: string;
    live: boolean;
    class?: string;
  }

  const { messageId, live, class: className }: Props = $props();

  const extras = useChatExtras();
  const interaction = useChatInteraction();
  const invocationActions = useAppInvocationActions();

  const promises = $derived(extras?.promises?.forMessage(messageId) ?? NO_PROMISES);
  const followUp = $derived(extras?.followUps?.forMessage(messageId));
  const answered = $derived(extras?.invocations.forResult(messageId) ?? NO_INVOCATIONS);
</script>

{#if extras && (promises.length > 0 || followUp || answered.length > 0)}
  <div
    class={cn("flex min-h-6 min-w-0 flex-wrap items-center gap-x-2 gap-y-1", className)}
    data-chat-extras=""
  >
    {#each promises as promise (promise.id)}
      <PromiseChip
        {promise}
        now={extras.now()}
        {live}
        onDone={() => extras.promises?.markDone(promise)}
        onDrop={() => extras.promises?.drop(promise)}
        onReopen={() => extras.promises?.reopen(promise)}
        onjump={interaction.jumpToMessage}
      />
    {/each}

    {#if followUp}
      <FollowUpMarker {followUp} now={extras.now()} />
    {/if}

    {#each answered as invocation (invocation.id)}
      {@const notice = Option.getOrUndefined(invocationNoticeOf(invocation.notice))}

      {#if notice}
        <AppInvocationNoticeCard
          {invocation}
          {notice}
          mark={false}
          onDismiss={() => invocationActions.dismiss(invocation.id)}
          class="w-full"
        />
      {/if}
    {/each}
  </div>
{/if}
