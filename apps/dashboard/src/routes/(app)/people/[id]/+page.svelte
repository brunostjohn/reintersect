<script lang="ts">
  import type { PageProps } from "./$types";
  import { createId } from "@paralleldrive/cuid2";
  import { m } from "@reintersect/copy/messages";
  import { userDisplayName } from "@reintersect/effect/clientUtils";
  import { NotificationKeys } from "@reintersect/effect/schema";
  import { IsTabletOrBelow } from "@reintersect/ui";
  import { mutators, queries } from "@reintersect/zero";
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
  import { useAppStartup, useAppStartupReady } from "$lib/stores/appStartup.svelte";

  const { data }: PageProps = $props();

  const toMemberId = $derived(data.id);

  const personQuery = useZeroQuery(() => queries.people.person({ memberId: toMemberId }));
  const startup = useAppStartup();
  useAppStartupReady(
    () =>
      !personQuery.stale &&
      (personQuery.current?.id === toMemberId ||
        personQuery.complete ||
        personQuery.error !== undefined),
  );
  useNotificationRead(() => NotificationKeys.conversation(toMemberId));

  const realtimeActivity = useRealtimeActivity();
  $effect(() => {
    if (startup?.pending) return;
    return realtimeActivity.registerViewingDm(toMemberId);
  });

  let display = $state<ReturnType<typeof MessageDisplay> | null>(null);
  const appShell = useAppShellContext();
  const isTabletOrBelow = new IsTabletOrBelow();

  $effect(() => {
    if (!isTabletOrBelow.current) return;

    return appShell.setMobileTopbar(mobileTopbar);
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
      titleStore.title = m.dms_person_page_title({
        name: userDisplayName(personQuery.current.user),
      });
    }
  });
</script>

{#snippet mobileTopbar()}
  <MessagePartner memberId={toMemberId} />
{/snippet}

<div class="relative flex h-full min-h-0 w-full flex-col overflow-hidden">
  {#if !isTabletOrBelow.current}
    <div class="flex h-12 shrink-0 items-center border-b border-border/70 bg-background px-3">
      <MessagePartner memberId={toMemberId} />
    </div>
  {/if}

  {#if personQuery.notFound}
    <MessagesNotFound />
  {:else}
    <div class="min-h-0 flex-1">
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
