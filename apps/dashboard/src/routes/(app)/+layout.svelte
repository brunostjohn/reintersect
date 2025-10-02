<script lang="ts">
  import { type Snippet } from "svelte";
  import { Sidebar } from "@reintersect/ui";
  import { AppSidebar } from "$lib/components/ui/sidebar";
  import { Composer, composerState } from "$lib/components/composer";
  import Intercom from "$lib/components/Intercom.svelte";
  import { AuthGuard, FeatureBaseSDK } from "$lib/components";
  import FeatureBase from "$lib/components/FeatureBase.svelte";
  import { createAIContext } from "@ai-sdk/svelte";
  import { ZeroInit } from "$lib/components/zero";
  import ErrorBoundary from "./ErrorBoundary.svelte";
  import { captureException } from "@sentry/sveltekit";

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

  // THIS NEEDS TO BE REIMPLEMENTED
  // $effect(() => {
  //   if (meMemberQuery.current?.user) {
  //     setUser({
  //       id: meMemberQuery.current?.user.id,
  //       email: meMemberQuery.current?.user.email,
  //       name: `${meMemberQuery.current?.user.firstName} ${meMemberQuery.current?.user.lastName}`,
  //       firstName: meMemberQuery.current?.user.firstName,
  //       lastName: meMemberQuery.current?.user.lastName,
  //     });

  //     if (!posthog._isIdentified()) {
  //       posthog.identify(meMemberQuery.current?.user.id, {
  //         email: meMemberQuery.current?.user.email,
  //         name: `${meMemberQuery.current?.user.firstName} ${meMemberQuery.current?.user.lastName}`,
  //         firstName: meMemberQuery.current?.user.firstName,
  //         lastName: meMemberQuery.current?.user.lastName,
  //       });

  //       if (activeOrg) {
  //         posthog.group("organization", activeOrg.id, {
  //           name: activeOrg.name,
  //           dateJoined: activeOrg.createdAt.toISOString(),
  //         });
  //       }
  //     }

  //     const featureFlags =
  //       getClient()?.getIntegrationByName<FeatureFlagsIntegration>("FeatureFlags");

  //     if (featureFlags) {
  //       posthog.onFeatureFlags((flags: string[], variants: Record<string, string | boolean>) => {
  //         flags.forEach((flag) => {
  //           featureFlags.addFeatureFlag(flag, true);
  //         });

  //         Object.entries(variants).forEach(([flag, value]) => {
  //           featureFlags.addFeatureFlag(flag, value);
  //         });
  //       });
  //     }
  //   } else {
  //     setUser(null);
  //     posthog.reset();
  //   }
  // });

  createAIContext();
</script>

<svelte:window onkeydown={handleKeyDown} />

<AuthGuard>
  <ZeroInit>
    <Intercom />
    <FeatureBaseSDK />
    <FeatureBase />

    <Sidebar.Provider
      style="--sidebar-width: 20rem; --sidebar-width-mobile: 20rem;"
      class="bg-background desktop:!bg-background/70"
    >
      <Composer />
      <AppSidebar />
      <Sidebar.Inset class="bg-background desktop:!bg-transparent max-w-full overflow-x-hidden">
        <!-- <AppHeader /> -->
        <div
          class="bg-background desktop:!bg-transparent desktop:p-4 desktop:pl-0 desktop:drag h-full w-full max-w-full overflow-x-hidden"
        >
          <main
            class="full bg-background desktop:rounded-xl desktop:border desktop:border-border/70 desktop:no-drag desktop:max-h-full desktop:overflow-y-auto relative h-full w-full overflow-x-hidden"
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
