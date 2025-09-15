<script lang="ts">
  import { type Snippet } from "svelte";
  import { Sidebar } from "@reintersect/ui";
  import { posthog } from "$lib/posthog";
  import { getClient, setUser, type FeatureFlagsIntegration } from "@sentry/sveltekit";
  import { AppSidebar } from "$lib/components/ui/sidebar";
  import { Composer, composerState } from "$lib/components/composer";
  import { reactiveQueryArgs, useSession } from "$lib/hooks";
  import { eden } from "$lib/backendClient";
  import Intercom from "$lib/components/Intercom.svelte";
  import { PickOrgDialog } from "$lib/components/ui";
  import { AuthGuard, FeatureBaseSDK } from "$lib/components";
  import FeatureBase from "$lib/components/FeatureBase.svelte";
  import { createAIContext } from "@ai-sdk/svelte";
  import { ZeroInit } from "$lib/components/zero";
  import { createQuery } from "@tanstack/svelte-query";
  import { jwtDecode } from "jwt-decode";
  import { dev } from "$app/environment";
  import { API_URL } from "$lib/constants";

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

  const session = useSession();
  const orgs = eden.organisations.get.createQuery();
  const activeOrg = $derived($orgs.data?.find?.(({ active }) => active));

  $effect(() => {
    if ($session.data?.user) {
      setUser({
        id: $session.data.user.id,
        email: $session.data.user.email,
        name: `${$session.data.user.firstName} ${$session.data.user.lastName}`,
        firstName: $session.data.user.firstName,
        lastName: $session.data.user.lastName,
      });

      if (!posthog._isIdentified()) {
        posthog.identify($session.data.user.id, {
          email: $session.data.user.email,
          name: `${$session.data.user.firstName} ${$session.data.user.lastName}`,
          firstName: $session.data.user.firstName,
          lastName: $session.data.user.lastName,
        });

        if (activeOrg) {
          posthog.group("organization", activeOrg.id, {
            name: activeOrg.name,
            dateJoined: activeOrg.createdAt.toISOString(),
          });
        }
      }

      const featureFlags =
        getClient()?.getIntegrationByName<FeatureFlagsIntegration>("FeatureFlags");

      if (featureFlags) {
        posthog.onFeatureFlags((flags: string[], variants: Record<string, string | boolean>) => {
          flags.forEach((flag) => {
            featureFlags.addFeatureFlag(flag, true);
          });

          Object.entries(variants).forEach(([flag, value]) => {
            featureFlags.addFeatureFlag(flag, value);
          });
        });
      }
    } else {
      setUser(null);
      posthog.reset();
    }
  });

  createAIContext();

  const jwt = createQuery(
    reactiveQueryArgs(() => ({
      queryKey: ["zeroJwt", $session.data?.member?.id],
      refetchInterval: false,
      refetchOnWindowFocus: false,
      refetchOnMount: false,
      refetchOnReconnect: false,
      refetchIntervalInBackground: false,

      // queryFn: async () =>
      //   new Promise<string | undefined>(async (resolve, reject) => {
      //     await auth.getSession({
      //       fetchOptions: {
      //         onSuccess: (ctx) => {
      //           const jwt = ctx.response.headers.get("set-auth-jwt");
      //           resolve(jwt ?? undefined);
      //         },
      //         onError: (error) => {
      //           reject(error);
      //         },
      //       },
      //     });
      //   }),
      queryFn: async () => {
        const response = await fetch(`${API_URL}/auth/get-session`, {
          credentials: "include",
        });

        const jwt = response.headers.get("set-auth-jwt");

        if (!jwt) {
          throw new Error("No JWT found");
        }

        return jwt;
      },
    }))
  );

  const decodedJwt = $derived($jwt.data ? jwtDecode($jwt.data) : undefined);
</script>

<svelte:window onkeydown={handleKeyDown} />

<AuthGuard>
  <ZeroInit
    userID={$session.data?.member?.id ?? "anon"}
    auth={async (e) => {
      if (e === "invalid-token") {
        await $jwt.refetch();
        return $jwt.data;
      }

      return $jwt.data;
    }}
    {decodedJwt}
    kvStore={dev ? "mem" : "idb"}
  >
    <Intercom />
    <FeatureBaseSDK />
    <FeatureBase />
    <PickOrgDialog open={!activeOrg && !$orgs.isFetching} />

    <Sidebar.Provider
      style="--sidebar-width: 20rem; --sidebar-width-mobile: 20rem;"
      class="bg-background desktop:!bg-background/70"
    >
      <Composer />
      <AppSidebar />
      <Sidebar.Inset class="bg-background desktop:!bg-transparent">
        <!-- <AppHeader /> -->
        <div
          class="bg-background desktop:!bg-transparent desktop:p-4 desktop:pl-0 desktop:drag h-full w-full"
        >
          <main
            class="full bg-background desktop:rounded-xl desktop:border desktop:border-border/70 desktop:no-drag desktop:max-h-full desktop:overflow-y-auto relative h-full w-full"
          >
            <!-- <svelte:boundary>
        {@render children()}

        {#snippet failed(error, reset)}
          <ErrorBoundary {error} {reset} />
        {/snippet}
      </svelte:boundary> -->
            {@render children()}
          </main>
        </div>
      </Sidebar.Inset>
    </Sidebar.Provider>
  </ZeroInit>
</AuthGuard>
