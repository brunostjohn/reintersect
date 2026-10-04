<script lang="ts">
  import { COMPLETE, ERRORED, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import ConnectedWelcomeBanner from "./ConnectedWelcomeBanner.svelte";
  import { useCircleConnection } from "./circleConnection.svelte";

  const northwindHost = {
    id: "peer-northwind-host",
    kind: "reintersect",
    role: "host",
    status: "active",
    statusReason: null,
    displayName: "Northwind",
    avatarUrl: null,
    organizationId: null,
  } as const;

  const acmePeer = {
    id: "peer-acme",
    kind: "reintersect",
    role: "peer",
    status: "active",
    statusReason: null,
    displayName: "Acme",
    avatarUrl: null,
    organizationId: null,
  } as const;

  const STORY_CONVERTED_CIRCLE = {
    id: "team-northwind-launch",
    name: "Northwind launch",
    connectPeer: {
      ...acmePeer,
      connection: { peers: [northwindHost, acmePeer] },
      disconnectedAt: null,
      updatedAt: Date.UTC(2026, 8, 28),
    },
  };

  interface Props {
    scenario?: "populated" | "loading" | "error" | "empty";
  }

  const { scenario = "populated" }: Props = $props();

  let dismissed = $state(false);

  const connectionView = () => {
    if (scenario === "loading") return { current: undefined, details: UNKNOWN };
    if (scenario === "error") return { current: undefined, details: ERRORED };
    if (scenario === "empty") return { current: undefined, details: COMPLETE };

    return { current: STORY_CONVERTED_CIRCLE.connectPeer, details: COMPLETE };
  };

  setStoryZero((queryName) =>
    queryName === "connect.forCircle"
      ? connectionView()
      : { current: undefined, details: COMPLETE },
  );

  const circleConnection = useCircleConnection(() => STORY_CONVERTED_CIRCLE.id);
  const connection = $derived(circleConnection.identity);
  const counterpart = $derived(connection?.counterpart);
</script>

<main class="flex min-h-48 flex-col gap-4 bg-background p-6 text-foreground">
  {#if counterpart && connection?.live && !dismissed}
    <ConnectedWelcomeBanner
      workspace={counterpart.displayName}
      ondismiss={() => (dismissed = true)}
    />
  {/if}
  <h1 class="text-[22px] font-semibold leading-none tracking-[-0.02em]">
    {counterpart?.displayName ?? STORY_CONVERTED_CIRCLE.name}
  </h1>
</main>
