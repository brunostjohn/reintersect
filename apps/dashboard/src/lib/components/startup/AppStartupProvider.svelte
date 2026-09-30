<script lang="ts">
  import type { Snippet } from "svelte";
  import { queries } from "@reintersect/zero";
  import { onMount, untrack } from "svelte";
  import { on } from "svelte/events";
  import { analytics } from "$lib/analytics";
  import { hasResolvedTarget } from "$lib/components/favourites/favouriteTarget";
  import { useZeroQuery } from "$lib/components/zero";
  import { APP_STARTUP_TIMEOUT_MS, provideAppStartup } from "$lib/stores/appStartup.svelte";
  import AppStartupScreen from "./AppStartupScreen.svelte";

  interface Props {
    children: Snippet;
  }

  const { children }: Props = $props();

  const startup = provideAppStartup();
  const member = useZeroQuery(() => queries.people.meMember());
  const org = useZeroQuery(() => queries.orgs.current());
  const circles = useZeroQuery(() => queries.circles.myCircles());
  const people = useZeroQuery(() => queries.people.myPeople());
  const favourites = useZeroQuery(() => queries.favourites.mine());
  const startedAt = performance.now();
  const identity = [member, org];
  const navigation = [circles, people, favourites];
  const hasNavigation = $derived(
    (!circles.stale && circles.current?.some(({ team }) => Boolean(team))) ||
      (!people.stale &&
        people.current?.some(({ user }) => user?.firstName != null && user?.lastName != null)) ||
      (!favourites.stale && favourites.current?.some(hasResolvedTarget)),
  );
  const releaseShell = startup.register(
    () =>
      identity.every(
        (query) =>
          !query.stale && (query.complete || query.incompleteWithData || query.error !== undefined),
      ) &&
      (hasNavigation ||
        navigation.every((query) => !query.stale && (query.complete || query.error !== undefined))),
  );
  let mounted = $state(false);

  const reveal = (reason: "ready" | "timeout" | "offline") => {
    if (!startup.pending) return;
    startup.reveal();
    analytics.capture("app_startup_revealed", {
      reason,
      duration_ms: Math.round(performance.now() - startedAt),
    });
  };

  onMount(() => {
    const frame = requestAnimationFrame(() => (mounted = true));
    const timeout = window.setTimeout(() => reveal("timeout"), APP_STARTUP_TIMEOUT_MS);
    const stopOffline = on(window, "offline", () => reveal("offline"));
    if (!navigator.onLine) reveal("offline");

    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timeout);
      stopOffline();
      releaseShell();
    };
  });

  $effect(() => {
    if (startup.pending && mounted && startup.ready) untrack(() => reveal("ready"));
  });
</script>

<AppStartupScreen pending={startup.pending}> {@render children()} </AppStartupScreen>
