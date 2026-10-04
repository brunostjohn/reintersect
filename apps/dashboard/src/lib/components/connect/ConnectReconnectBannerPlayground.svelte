<script lang="ts">
  import { ConnectRPC } from "@reintersect/backend/client";
  import { ConnectDisabledError } from "@reintersect/effect/errors";
  import { Toaster } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { Effect } from "effect";
  import { onDestroy } from "svelte";
  import { COMPLETE, ERRORED, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import { installFakeBackend } from "$lib/story/fakeBackend";
  import { Pace } from "$lib/story/fakeBackend/pace.svelte";
  import { rpcRoute } from "$lib/story/fakeBackend/rpcFraming";
  import ConnectReconnectBanner from "./ConnectReconnectBanner.svelte";

  type BannerStoryState =
    | "populated"
    | "loading"
    | "error"
    | "empty"
    | "connected"
    | "member"
    | "copyFails";

  interface Props {
    state?: BannerStoryState;
  }

  const { state = "populated" }: Props = $props();

  const TEAM_ID = "team-ext-acme";

  const INVITE_URL = "https://shared.reintersect.com/connect/join/cinvitestory0000000000001";

  const hostPeer = {
    id: "peer-host",
    connectionId: "connection-story",
    teamId: TEAM_ID,
    kind: "reintersect",
    role: "host",
    status: "active",
    statusReason: null,
    displayName: "Reintersect",
    avatarUrl: null,
    organizationId: "organization-story",
    disconnectedAt: null,
    updatedAt: Date.UTC(2026, 8, 20),
  };

  const slackPeer = {
    ...hostPeer,
    id: "peer-acme-slack",
    kind: "slack",
    role: "peer",
    teamId: null,
    displayName: "Acme",
    organizationId: null,
  };

  const importRow = $derived({
    id: "import-story",
    groups: [
      {
        id: "group-acme",
        teamId: TEAM_ID,
        team: { id: TEAM_ID, slug: "ext-acme" },
        channels: [
          { id: "channel-internal", reconnectAfterImport: false },
          { id: "channel-ext-acme", reconnectAfterImport: state !== "empty" },
        ],
      },
    ],
  });
  const membership = $derived({
    id: "team-member-story",
    teamId: TEAM_ID,
    role: state === "member" ? "member" : "admin",
    disabled: false,
  });

  const connectionFor = () => ({
    ...hostPeer,
    connection: { peers: state === "connected" ? [hostPeer, slackPeer] : [hostPeer] },
  });

  const view = (queryName: string | undefined) => {
    if (state === "loading") return { current: undefined, details: UNKNOWN };
    if (state === "error") return { current: undefined, details: ERRORED };
    if (queryName === "slackImports.latest") return { current: importRow, details: COMPLETE };
    if (queryName === "circles.meMember") return { current: membership, details: COMPLETE };
    if (queryName === "connect.forCircle") return { current: connectionFor(), details: COMPLETE };

    return { current: undefined, details: COMPLETE };
  };

  const pace = new Pace("realistic");
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });

  setStoryZero(view);

  const uninstall = installFakeBackend({
    pace,
    rpc: {
      "/rpc/connect": rpcRoute(ConnectRPC)({
        CreateInvite: () =>
          state === "copyFails"
            ? Effect.fail(new ConnectDisabledError())
            : Effect.succeed({ token: "cinvitestory0000000000001", url: INVITE_URL }),
      }),
    },
    http: [],
    uploads: { pace, origin: "https://storybook.invalid/uploads", complete: () => undefined },
    openTab: () => undefined,
  });

  onDestroy(() => {
    uninstall();
    pace.clear();
    queryClient.clear();
  });
</script>

<QueryClientProvider client={queryClient}>
  <main class="flex min-h-48 flex-col gap-4 bg-background p-6 text-foreground">
    <ConnectReconnectBanner teamId={TEAM_ID} />
  </main>
</QueryClientProvider>
<Toaster />
