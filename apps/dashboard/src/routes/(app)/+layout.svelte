<script lang="ts">
  import { type Snippet } from "svelte";
  import { Sidebar } from "@reintersect/ui";
  import { AppSidebar, SettingsSidebar } from "$lib/components/ui/sidebar";
  import { Composer, composerState } from "$lib/components/composer";
  import Intercom from "$lib/components/Intercom.svelte";
  import { AuthGuard, FeatureBaseSDK } from "$lib/components";
  import FeatureBase from "$lib/components/FeatureBase.svelte";
  import { createAIContext } from "@ai-sdk/svelte";
  import { ZeroInit } from "$lib/components/zero";
  import ErrorBoundary from "./ErrorBoundary.svelte";
  import { captureException } from "@sentry/sveltekit";
  import Tracker from "$lib/components/Tracker.svelte";
  import { page } from "$app/state";
  import { TitleGuy, Notifier } from "$lib/components/ui";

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
</script>

<svelte:window onkeydown={handleKeyDown} />

<AuthGuard>
  <ZeroInit>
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
      {#if isSettingsRoute}
        <SettingsSidebar />
      {:else}
        <AppSidebar />
      {/if}
      <Sidebar.Inset class="max-w-full overflow-x-hidden bg-background desktop:!bg-transparent">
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
  </ZeroInit>
</AuthGuard>
