<script lang="ts">
  import type { Snippet } from "svelte";
  import { createAIContext } from "@ai-sdk/svelte";
  import { Sidebar } from "@reintersect/ui";
  import { captureException } from "@sentry/sveltekit";
  import { afterNavigate } from "$app/navigation";
  import { page } from "$app/state";
  import { AuthGuard, FeatureBaseSDK } from "$lib/components";
  import { Composer, composerState } from "$lib/components/composer";
  import FeatureBase from "$lib/components/FeatureBase.svelte";
  import Intercom from "$lib/components/Intercom.svelte";
  import Tracker from "$lib/components/Tracker.svelte";
  import { CircleAddMembersDialog } from "$lib/components/teams";
  import UploadProvider from "$lib/components/UploadProvider.svelte";
  import { Notifier, TitleGuy } from "$lib/components/ui";
  import { AppSidebar, SettingsSidebar } from "$lib/components/ui/sidebar";
  import { ZeroInit } from "$lib/components/zero";
  import { DevToolsScreen } from "$lib/devtools";
  import { dev } from "$lib/utils";
  import ErrorBoundary from "./ErrorBoundary.svelte";

  interface Props {
    children: Snippet;
  }

  const { children }: Props = $props();

  const handleKeyDown = (e: KeyboardEvent) => {
    if (e.shiftKey && e.key === "n") {
      e.preventDefault();
      composerState.open = true;
    }
  };

  const isSettingsRoute = $derived(page.url.pathname.startsWith("/settings"));

  createAIContext();

  afterNavigate((navigation) => {
    if (navigation.type !== "popstate") {
      document.getElementById("main-content")?.scrollTo(0, 0);
    }
  });
</script>

<svelte:window onkeydown={handleKeyDown} />

<AuthGuard>
  <ZeroInit>
    <UploadProvider>
      {#if dev && !import.meta.env.VITE_PLAYWRIGHT}
        <DevToolsScreen />
      {/if}
      <TitleGuy />
      <Intercom />
      <FeatureBaseSDK />
      <FeatureBase />
      <Tracker />
      <Notifier />
      <Sidebar.Provider
        style="--sidebar-width: 20rem; --sidebar-width-mobile: 20rem;"
        class="bg-background desktop:!bg-background/70"
      >
        <Composer />
        <CircleAddMembersDialog />
        {#if isSettingsRoute}
          <SettingsSidebar />
        {:else}
          <AppSidebar />
        {/if}
        <Sidebar.Inset
          class="min-w-0 max-w-full overflow-hidden bg-background desktop:!bg-transparent"
        >
          <!-- <AppHeader /> -->
          <div
            class="h-full w-full max-w-full overflow-x-hidden bg-background desktop:!bg-transparent desktop:p-4 desktop:pl-0 desktop:drag"
          >
            <main
              class="full relative h-full w-full overflow-x-hidden bg-background desktop:max-h-full desktop:overflow-y-auto desktop:rounded-xl desktop:border desktop:border-border/70 desktop:no-drag"
              id="main-content"
            >
              <svelte:boundary
                onerror={(error) => {
                  console.error(error);
                  captureException(error);
                }}
              >
                {@render children()}

                {#snippet failed(error, reset)}
                  <ErrorBoundary {error} {reset} />
                {/snippet}
              </svelte:boundary>
            </main>
          </div>
        </Sidebar.Inset>
      </Sidebar.Provider>
    </UploadProvider>
  </ZeroInit>
</AuthGuard>
