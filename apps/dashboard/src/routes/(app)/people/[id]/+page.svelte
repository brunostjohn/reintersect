<script lang="ts">
  import type { PageProps } from "./$types";
  import { m } from "@reintersect/copy/messages";
  import { userDisplayName } from "@reintersect/effect/clientUtils";
  import { NotificationKeys } from "@reintersect/effect/schema";
  import { IsTabletOrBelow } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { createHotkey } from "@tanstack/svelte-hotkeys";
  import PanelToggleButton from "$lib/components/agents/panel/PanelToggleButton.svelte";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { DmChat, DmTopbar, MessagesNotFound } from "$lib/components/dms";
  import { DmContextLayout, DmContextPanel, useDmContextOpen } from "$lib/components/dms/context";
  import { useZeroQuery } from "$lib/components/zero";
  import { shouldAutofocusComposer } from "$lib/composerAutofocus";
  import { useNotificationRead, useTitle } from "$lib/hooks";
  import { useCircleChatFlag } from "$lib/hooks/useCircleChatFlag.svelte";
  import { useDmContextPrefetch } from "$lib/prefetches/useDmPrefetch.svelte";
  import { INTENT_PREFETCH_TTL, usePrefetchIntent } from "$lib/prefetches/usePrefetchIntent.svelte";
  import { useRealtimeActivity } from "$lib/realtimeActivity";
  import { useAppShellContext } from "$lib/stores/appShell.svelte";
  import { useAppStartup, useAppStartupReady } from "$lib/stores/appStartup.svelte";

  const { data }: PageProps = $props();

  const partnerId = $derived(data.id);

  const personQuery = useZeroQuery(() => queries.people.person({ memberId: partnerId }));
  const startup = useAppStartup();
  useAppStartupReady(
    () =>
      !personQuery.stale &&
      (personQuery.current?.id === partnerId ||
        personQuery.complete ||
        personQuery.error !== undefined),
    "person",
  );
  useNotificationRead(() => NotificationKeys.conversation(partnerId));

  const realtimeActivity = useRealtimeActivity();
  $effect(() => {
    if (startup?.pending) return;
    return realtimeActivity.registerViewingDm(partnerId);
  });

  const appShell = useAppShellContext();
  const isTabletOrBelow = new IsTabletOrBelow();

  const auth = useAuthContext();
  const flag = useCircleChatFlag();
  const context = useDmContextOpen();
  const contextIntent = usePrefetchIntent();

  const contextEnabled = $derived(flag.flagValue === true && partnerId !== auth.memberId);
  const toggleShown = $derived(contextEnabled && !personQuery.notFound);

  useDmContextPrefetch(() => ({
    partnerId: toggleShown && contextIntent.active ? partnerId : undefined,
    ttl: INTENT_PREFETCH_TTL,
  }));

  createHotkey("Control+`", context.toggle, () => ({
    enabled: toggleShown,
    ignoreInputs: false,
    preventDefault: true,
  }));

  $effect(() => {
    if (!isTabletOrBelow.current) return;

    return appShell.setMobileTopbar(mobileTopbar);
  });

  useTitle((titleStore) => {
    if (personQuery.current?.user) {
      titleStore.title = m.dms_person_page_title({
        name: userDisplayName(personQuery.current.user),
      });
    }
  });
</script>

{#snippet mobileTopbar()}
  <DmTopbar
    {partnerId}
    placement="phone"
    context={contextEnabled ? context : undefined}
    toggleIntent={contextIntent.attach}
  />
{/snippet}

{#snippet desktopHeader()}
  <DmTopbar {partnerId} placement="page" context={contextEnabled ? context : undefined} />
{/snippet}

<div class="relative flex h-full min-h-0 w-full flex-col overflow-hidden">
  {#if personQuery.notFound}
    {#if !isTabletOrBelow.current}
      {@render desktopHeader()}
    {/if}
    <MessagesNotFound />
  {:else}
    <DmContextLayout
      enabled={contextEnabled}
      open={context.open}
      size={context.size}
      onsize={context.setSize}
      onclose={context.close}
    >
      {#key partnerId}
        <DmChat
          {partnerId}
          header={isTabletOrBelow.current ? null : desktopHeader}
          autofocus={shouldAutofocusComposer()}
        />
      {/key}

      {#snippet pane(placement)}
        {#key partnerId}
          <DmContextPanel {partnerId} {placement} onclose={context.close} />
        {/key}
      {/snippet}
    </DmContextLayout>

    {#if toggleShown && !isTabletOrBelow.current}
      <div
        data-desktop-titlebar-controls
        class="absolute right-3 top-0 z-30 flex h-12 items-center"
      >
        <PanelToggleButton
          panel={context}
          data-dm-context-toggle=""
          {@attach contextIntent.attach}
        />
      </div>
    {/if}
  {/if}
</div>
