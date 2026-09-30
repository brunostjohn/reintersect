<script lang="ts">
  import type { Snapshot } from "@sveltejs/kit";
  import type { Snippet } from "svelte";
  import { createAIContext } from "@ai-sdk/svelte";
  import { IsTabletOrBelow, Sidebar } from "@reintersect/ui";
  import { createHotkey } from "@tanstack/svelte-hotkeys";
  import { useQueryClient } from "@tanstack/svelte-query";
  import { onMount, untrack } from "svelte";
  import { afterNavigate, goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import { AuthGuard } from "$lib/components";
  import PendingSendProvider from "$lib/components/agents/PendingSendProvider.svelte";
  import { Composer, composerState } from "$lib/components/composer";
  import DesktopHistoryNavigation from "$lib/components/DesktopHistoryNavigation.svelte";
  import { dialogHandoff } from "$lib/components/dialogHandoff.svelte";
  import FeatureBase from "$lib/components/FeatureBase.svelte";
  import Intercom from "$lib/components/Intercom.svelte";
  import NotificationNavigationMessageListener from "$lib/components/notifications/NotificationNavigationMessageListener.svelte";
  import { setNotificationReadContext } from "$lib/components/notifications/readContext.svelte";
  import CommandPalette from "$lib/components/palette/CommandPalette.svelte";
  import { paletteState } from "$lib/components/palette/paletteState.svelte";
  import SearchTopbarButton from "$lib/components/palette/SearchTopbarButton.svelte";
  import { SetupChecklistProvider } from "$lib/components/setup";
  import TipTapContextProvider from "$lib/components/TipTapContextProvider.svelte";
  import Tracker from "$lib/components/Tracker.svelte";
  import {
    CircleAddMembersDialog,
    CircleBookmarkDialog,
    DeleteBookmarkFolderDialog,
  } from "$lib/components/teams";
  import NewPostTopbarButton from "$lib/components/teams/NewPostTopbarButton.svelte";
  import { Notifier, TitleGuy } from "$lib/components/ui";
  import { ConnectProviderDialog } from "$lib/components/ui/settings/parts/agents/connect";
  import { providerConnection } from "$lib/components/ui/settings/parts/agents/connect/providerConnection.svelte";
  import SettingsMobileHeader from "$lib/components/ui/settings/SettingsMobileHeader.svelte";
  import { useSettingsReturnNavigation } from "$lib/components/ui/settings/useSettingsReturnNavigation";
  import { AppSidebar, SettingsSidebar } from "$lib/components/ui/sidebar";
  import { ZeroInit } from "$lib/components/zero";
  import DevToolsLoader from "$lib/devtools/DevToolsLoader.svelte";
  import { scheduleStaleLocalEditorDraftSweep, useIdleArmed, useIsDesktop } from "$lib/hooks";
  import { UserPreferencesProvider } from "$lib/preferences";
  import AppPrefetches from "$lib/prefetches/AppPrefetches.svelte";
  import { PushNotificationsProvider } from "$lib/pushNotifications";
  import AppShortcutLaunchHandler from "$lib/pwa/AppShortcutLaunchHandler.svelte";
  import { setRealtimeActivityContext } from "$lib/realtimeActivity";
  import { setActiveCircleContext } from "$lib/stores/activeCircle.svelte";
  import { setAppShellContext } from "$lib/stores/appShell.svelte";
  import { provideCircleActivityVisit } from "$lib/stores/circleActivityVisit.svelte";
  import { provideCircleFeedPageSize } from "$lib/stores/circleFeedPageSize";
  import { setIdleContext } from "$lib/stores/idle.svelte";
  import ErrorBoundary from "./ErrorBoundary.svelte";

  interface Props {
    children: Snippet;
  }

  const { children }: Props = $props();

  const queryClient = useQueryClient();
  const activeCircle = setActiveCircleContext();

  useSettingsReturnNavigation();

  createHotkey("Shift+N", () => {
    composerState.openFrom({
      circleId: activeCircle.circleId ?? undefined,
      entrypoint: "keyboard_shortcut",
    });
  });

  const isDesktop = useIsDesktop();
  const idleArmed = useIdleArmed();
  const composerMounted = $derived(idleArmed.current || composerState.open);
  const paletteMounted = $derived(idleArmed.current || paletteState.open);

  createHotkey("Mod+,", () => {
    void goto(resolve("/settings"));
  });

  createHotkey(
    "Mod+K",
    () => {
      if (dialogHandoff.openPaletteFromComposer()) return;

      paletteState.openFrom({ entrypoint: "keyboard_shortcut" });
    },
    { ignoreInputs: false },
  );

  $effect(() => {
    if (paletteState.open !== composerState.open) return;

    untrack(() => dialogHandoff.resume());
  });

  const isSettingsRoute = $derived(page.url.pathname.startsWith("/settings"));

  const appShell = setAppShellContext();

  export const snapshot: Snapshot<number> = {
    capture: () => appShell.mainContent?.scrollTop ?? 0,
    restore: (scrollTop) => {
      appShell.mainContent?.scrollTo({ top: scrollTop, behavior: "instant" });
    },
  };

  const circleActivityVisit = provideCircleActivityVisit();
  provideCircleFeedPageSize();
  setNotificationReadContext();
  setIdleContext();
  setRealtimeActivityContext();
  const isTabletOrBelow = new IsTabletOrBelow();

  onMount(() => {
    if (page.url.searchParams.get("subscribed") === "true") {
      void queryClient
        .invalidateQueries({ queryKey: ["authContext"] })
        .then(() => queryClient.refetchQueries({ queryKey: ["authContext"] }));
    }
    const cancelDraftSweep = scheduleStaleLocalEditorDraftSweep();

    return cancelDraftSweep;
  });

  createAIContext();

  afterNavigate((navigation) => {
    const routeId = navigation.to?.route.id;
    const circleSlug = navigation.to?.params?.slug;

    if (!routeId?.startsWith("/(app)/circles/[slug]") || circleSlug === undefined) {
      circleActivityVisit.leaveCircleArea();
    } else {
      circleActivityVisit.enterCircle(circleSlug);
    }

    if (navigation.type !== "popstate" && !navigation.to?.url.hash) {
      appShell.mainContent?.scrollTo(0, 0);
    }
  });
</script>

<AuthGuard>
  <NotificationNavigationMessageListener />
  <AppShortcutLaunchHandler />
  <UserPreferencesProvider>
    <PushNotificationsProvider>
      <ZeroInit>
        <SetupChecklistProvider>
          <PendingSendProvider>
            <TipTapContextProvider>
              <DevToolsLoader screen />
              <TitleGuy />
              <Intercom />
              <FeatureBase />
              <AppPrefetches />
              <Tracker />
              <Notifier />
              <Sidebar.Provider
                style="--sidebar-width: 18rem; --sidebar-width-mobile: 18rem;"
                class="h-full min-h-0 overflow-hidden bg-background desktop:!bg-transparent"
              >
                {#if isDesktop.current}
                  <DesktopHistoryNavigation />
                {/if}
                {#if composerMounted}
                  <Composer />
                {/if}
                {#if paletteMounted}
                  <CommandPalette />
                {/if}
                <ConnectProviderDialog bind:open={providerConnection.open} />
                <CircleAddMembersDialog />
                <CircleBookmarkDialog />
                <DeleteBookmarkFolderDialog />
                {#if isSettingsRoute && !isTabletOrBelow.current}
                  <SettingsSidebar />
                {:else}
                  <AppSidebar />
                {/if}
                <Sidebar.Inset
                  class="h-full min-h-0 min-w-0 max-w-full overflow-hidden bg-background desktop:!bg-transparent"
                >
                  <div
                    class="app-shell relative flex h-full min-h-0 w-full max-w-full flex-col overflow-hidden bg-background"
                  >
                    {#if !appShell.hideMobileTopbar}
                      <div
                        data-testid="mobile-app-header"
                        class="app-mobile-header fixed inset-x-0 top-0 z-40 min-h-14 touch-pinch-zoom overflow-hidden border-b bg-background pt-[env(safe-area-inset-top,0px)] lg:hidden desktop:pt-4"
                      >
                        <div class="flex h-14 items-center px-3">
                          {#if isSettingsRoute}
                            <SettingsMobileHeader />
                          {:else}
                            <Sidebar.Trigger
                              class="size-10 rounded-full [-webkit-tap-highlight-color:transparent] hover:bg-transparent active:bg-muted"
                            />
                          {/if}
                          {#if !isSettingsRoute && appShell.mobileTopbar}
                            <div class="flex min-w-0 flex-1 items-center gap-1 pl-1">
                              {@render appShell.mobileTopbar()}
                            </div>
                          {:else if !isSettingsRoute}
                            <div class="ml-auto flex items-center gap-1">
                              <SearchTopbarButton />
                              <NewPostTopbarButton />
                            </div>
                          {/if}
                        </div>
                      </div>
                    {/if}
                    <main
                      bind:this={appShell.mainContent}
                      style:--mobile-topbar-offset="calc(3.5rem + env(safe-area-inset-top, 0px))"
                      class="relative min-h-0 w-full flex-1 scroll-pb-[max(1rem,env(safe-area-inset-bottom))] overflow-y-auto overflow-x-hidden overscroll-contain [scrollbar-gutter:stable] bg-background lg:pt-0 desktop:max-h-full desktop:border desktop:border-border/70 scroll-pt-14 pt-14"
                      id="main-content"
                    >
                      <svelte:boundary
                        onerror={(error) => {
                          console.error(error);
                        }}
                      >
                        {@render children()}

                        {#snippet failed(error: unknown, reset: () => void)}
                          <ErrorBoundary {error} {reset} />
                        {/snippet}
                      </svelte:boundary>
                    </main>
                  </div>
                </Sidebar.Inset>
              </Sidebar.Provider>
            </TipTapContextProvider>
          </PendingSendProvider>
        </SetupChecklistProvider>
      </ZeroInit>
    </PushNotificationsProvider>
  </UserPreferencesProvider>
</AuthGuard>

<style>
  .app-shell {
    padding-left: env(safe-area-inset-left, 0px);
    padding-right: env(safe-area-inset-right, 0px);
  }
  .app-mobile-header {
    padding-left: env(safe-area-inset-left, 0px);
    padding-right: env(safe-area-inset-right, 0px);
  }
  @media (max-width: 1023px) {
    .app-shell > main {
      padding-top: var(--mobile-topbar-offset);
      scroll-padding-top: var(--mobile-topbar-offset);
    }
  }
</style>
