<script lang="ts">
  import type { Snippet } from "svelte";
  import { createAIContext } from "@ai-sdk/svelte";
  import ChevronLeft from "@lucide/svelte/icons/chevron-left";
  import { cn, IsTabletOrBelow, Sidebar } from "@reintersect/ui";
  import { createHotkey } from "@tanstack/svelte-hotkeys";
  import { useQueryClient } from "@tanstack/svelte-query";
  import { onMount } from "svelte";
  import { afterNavigate, goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import { AuthGuard } from "$lib/components";
  import { Composer, composerState } from "$lib/components/composer";
  import FeatureBase from "$lib/components/FeatureBase.svelte";
  import Intercom from "$lib/components/Intercom.svelte";
  import { setNotificationReadContext } from "$lib/components/notifications/readContext.svelte";
  import TipTapContextProvider from "$lib/components/TipTapContextProvider.svelte";
  import Tracker from "$lib/components/Tracker.svelte";
  import { CircleAddMembersDialog } from "$lib/components/teams";
  import NewPostTopbarButton from "$lib/components/teams/NewPostTopbarButton.svelte";
  import { Notifier, TitleGuy } from "$lib/components/ui";
  import { AppSidebar, SettingsSidebar } from "$lib/components/ui/sidebar";
  import { ZeroInit } from "$lib/components/zero";
  import { DevToolsScreen } from "$lib/devtools";
  import { useIsDesktop } from "$lib/hooks";
  import AppPrefetches from "$lib/prefetches/AppPrefetches.svelte";
  import { setRealtimeActivityContext } from "$lib/realtimeActivity";
  import { setAppShellContext } from "$lib/stores/appShell.svelte";
  import { dev } from "$lib/utils";
  import ErrorBoundary from "./ErrorBoundary.svelte";

  interface Props {
    children: Snippet;
  }

  const { children }: Props = $props();
  const queryClient = useQueryClient();

  createHotkey("Shift+N", () => {
    composerState.openFrom({ entrypoint: "keyboard_shortcut" });
  });

  const isDesktop = useIsDesktop();

  createHotkey(
    "Mod+,",
    () => {
      void goto(resolve("/settings"));
    },
    () => ({
      enabled: isDesktop.current,
    }),
  );

  createHotkey(
    "Mod+[",
    () => {
      history.back();
    },
    () => ({
      enabled: isDesktop.current,
    }),
  );

  createHotkey(
    "Mod+]",
    () => {
      history.forward();
    },
    () => ({
      enabled: isDesktop.current,
    }),
  );

  // Mouse back/forward buttons aren't wired up by Electron either.
  const handleMouseNavButtons = (event: MouseEvent) => {
    if (!isDesktop.current) return;

    if (event.button === 3) {
      event.preventDefault();
      history.back();
    } else if (event.button === 4) {
      event.preventDefault();
      history.forward();
    }
  };

  const isSettingsRoute = $derived(page.url.pathname.startsWith("/settings"));
  const isSettingsIndexRoute = $derived(page.url.pathname === "/settings");

  let mainContentRef = $state<HTMLElement | null>(null);
  let activeScrollSource = $state<HTMLElement | null>(null);
  let topbarHidden = $state(false);
  let lastScrollTop = $state(0);
  let shouldAutoHideTopbar = $state(false);
  const appShell = setAppShellContext();
  setNotificationReadContext();
  setRealtimeActivityContext();
  const isTabletOrBelow = new IsTabletOrBelow();

  const handleScroll = (scrollTop: number) => {
    if (!shouldAutoHideTopbar) return;

    const delta = scrollTop - lastScrollTop;

    if (scrollTop < 12) {
      topbarHidden = false;
    } else if (delta > 8) {
      topbarHidden = true;
    } else if (delta < -8) {
      topbarHidden = false;
    }

    lastScrollTop = scrollTop;
  };

  $effect(() => {
    const scrollSource = activeScrollSource ?? mainContentRef;
    if (!scrollSource) return;

    lastScrollTop = scrollSource.scrollTop;
    const onScroll = () => handleScroll(scrollSource.scrollTop);
    scrollSource.addEventListener("scroll", onScroll, { passive: true });

    return () => scrollSource.removeEventListener("scroll", onScroll);
  });

  onMount(() => {
    if (page.url.searchParams.get("subscribed") === "true") {
      void queryClient
        .invalidateQueries({ queryKey: ["authContext"] })
        .then(() => queryClient.refetchQueries({ queryKey: ["authContext"] }));
    }

    const mediaQuery = window.matchMedia("(hover: none) and (pointer: coarse)");
    shouldAutoHideTopbar = mediaQuery.matches;

    const onPointerModeChange = (event: MediaQueryListEvent) => {
      shouldAutoHideTopbar = event.matches;
      if (!event.matches) topbarHidden = false;
    };

    mediaQuery.addEventListener("change", onPointerModeChange);

    const onActiveScrollSourceChange = (event: Event) => {
      activeScrollSource = (event as CustomEvent<HTMLElement | null>).detail;
      topbarHidden = false;
      lastScrollTop = activeScrollSource?.scrollTop ?? mainContentRef?.scrollTop ?? 0;
    };

    window.addEventListener("reintersect:mobile-scroll-source", onActiveScrollSourceChange);

    return () => {
      mediaQuery.removeEventListener("change", onPointerModeChange);
      window.removeEventListener("reintersect:mobile-scroll-source", onActiveScrollSourceChange);
    };
  });

  createAIContext();

  afterNavigate((navigation) => {
    if (navigation.type !== "popstate") {
      document.getElementById("main-content")?.scrollTo(0, 0);
    }
  });

  const navigateBackFromSettings = () => {
    if (isSettingsIndexRoute) {
      void (page.state.settingsReturnMeToUrl
        ? goto(page.state.settingsReturnMeToUrl)
        : goto(resolve("/")));
      return;
    }

    void goto(resolve("/settings"));
  };
</script>

<svelte:window onmouseup={handleMouseNavButtons} />

<AuthGuard>
  <ZeroInit>
    <TipTapContextProvider>
      {#if dev && !import.meta.env.VITE_PLAYWRIGHT}
        <DevToolsScreen />
      {/if}
      <TitleGuy />
      <Intercom />
      <FeatureBase />
      <AppPrefetches />
      <Tracker />
      <Notifier />
      <Sidebar.Provider
        style="--sidebar-width: 18rem; --sidebar-width-mobile: 18rem;"
        class="h-dvh min-h-0 overflow-hidden bg-background desktop:!bg-transparent"
      >
        <Composer />
        <CircleAddMembersDialog />
        {#if isSettingsRoute && !isTabletOrBelow.current}
          <SettingsSidebar />
        {:else}
          <AppSidebar />
        {/if}
        <Sidebar.Inset
          class="h-full min-h-0 min-w-0 max-w-full overflow-hidden bg-background desktop:!bg-transparent"
        >
          <div
            class="relative flex h-full min-h-0 w-full max-w-full flex-col overflow-hidden bg-background"
          >
            <div
              class={cn(
                "absolute inset-x-0 top-0 z-30 min-h-14 overflow-hidden border-b bg-background/95 backdrop-blur-md transition-[opacity,transform] duration-200 ease-out lg:hidden desktop:pt-4",
                topbarHidden
                  ? "pointer-events-none -translate-y-full opacity-0"
                  : "translate-y-0 opacity-100"
              )}
            >
              <div class="flex h-14 items-center px-3">
                {#if isSettingsRoute}
                  <button
                    type="button"
                    onclick={navigateBackFromSettings}
                    class="inline-flex h-10 items-center gap-1 rounded-full px-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground active:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    aria-label={isSettingsIndexRoute ? "Back to app" : "Back to settings"}
                  >
                    <ChevronLeft class="size-4" />
                    <span>{isSettingsIndexRoute ? "Back" : "Settings"}</span>
                  </button>
                {:else}
                  <Sidebar.Trigger
                    class="size-10 rounded-full [-webkit-tap-highlight-color:transparent] hover:bg-transparent active:bg-muted"
                  />
                {/if}
                {#if !isSettingsRoute}
                  <div class="ml-auto">
                    <NewPostTopbarButton />
                  </div>
                {/if}
              </div>
            </div>
            <main
              bind:this={mainContentRef}
              style:--mobile-topbar-offset={shouldAutoHideTopbar && topbarHidden ? "0rem" : "3.5rem"}
              class={cn(
                "relative min-h-0 w-full flex-1 scroll-pb-[max(1rem,env(safe-area-inset-bottom))] overflow-y-auto overflow-x-hidden overscroll-contain [scrollbar-gutter:stable] bg-background transition-[padding-top] duration-200 ease-out lg:pt-0 desktop:max-h-full desktop:border desktop:border-border/70",
                appShell.shouldPadMainForTopbar && !(shouldAutoHideTopbar && topbarHidden)
                  ? "pt-14"
                  : "pt-0"
              )}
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
  </ZeroInit>
</AuthGuard>
