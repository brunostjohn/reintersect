<script lang="ts">
  import type { PageProps } from "./$types";
  import { createId } from "@paralleldrive/cuid2";
  import { userDisplayName } from "@reintersect/effect/clientUtils";
  import { NotificationKeys } from "@reintersect/effect/schema";
  import { mutators, queries } from "@reintersect/zero";
  import { onMount } from "svelte";
  import {
    MessageComposer,
    MessageDisplay,
    MessagePartner,
    MessagesNotFound,
  } from "$lib/components/dms";
  import { useZero, useZeroQuery } from "$lib/components/zero";
  import { useNotificationRead, useTitle } from "$lib/hooks";
  import { useRealtimeActivity } from "$lib/realtimeActivity";
  import { useAppShellContext } from "$lib/stores/appShell.svelte";

  const { data }: PageProps = $props();

  const toMemberId = $derived(data.id);

  const personQuery = useZeroQuery(() => queries.people.person({ memberId: toMemberId }));
  useNotificationRead(() => NotificationKeys.conversation(toMemberId));

  const realtimeActivity = useRealtimeActivity();
  $effect(() => realtimeActivity.registerViewingDm(toMemberId));

  let display = $state<ReturnType<typeof MessageDisplay> | null>(null);
  const appShell = useAppShellContext();

  onMount(() => {
    appShell.setShouldPadMainForTopbar(false);

    return () => {
      appShell.setShouldPadMainForTopbar(true);
    };
  });

  const z = useZero();

  const createReaction = (messageId: string, reaction: string) => {
    z.mutate(
      mutators.messageReaction.create({
        emoji: reaction,
        messageId,
        id: createId(),
        createdAt: Date.now(),
      }),
    );
  };

  const removeReaction = (messageId: string, reaction: string) => {
    z.mutate(mutators.messageReaction.delete({ emoji: reaction, messageId }));
  };

  useTitle((titleStore) => {
    if (personQuery.current?.user) {
      titleStore.title = `${userDisplayName(personQuery.current.user)} | Reintersect`;
    }
  });
</script>

<div class="relative flex h-full min-h-0 w-full flex-col overflow-hidden">
  <div
    class="absolute left-0 right-0 top-[var(--mobile-topbar-offset,0rem)] z-10 flex w-full items-center gap-2 border-b px-3 py-2 backdrop-blur-md backdrop-brightness-110 dark:backdrop-brightness-50 backdrop-saturate-150 transition-[top] duration-200 ease-out sm:p-4 lg:top-0"
  >
    <MessagePartner memberId={toMemberId} />
  </div>

  {#if personQuery.notFound}
    <MessagesNotFound />
  {:else}
    <div class="min-h-0 flex-1 pt-12 sm:pt-[73px]">
      {#key toMemberId}
        <MessageDisplay
          id={toMemberId}
          bind:this={display}
          name={personQuery.current?.user?.firstName ?? ""}
          {createReaction}
          {removeReaction}
        />
      {/key}
    </div>
  {/if}

  {#if personQuery.current}
    <MessageComposer {toMemberId} display={() => display} />
  {/if}
</div>
