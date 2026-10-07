<script lang="ts">
  import type { ConnectChatChannelKind } from "@reintersect/database/zero";
  import type { ConnectChatProvider } from "@reintersect/effect/schema";
  import { ConnectRPC } from "@reintersect/backend/client";
  import { ConnectConversionClosedError } from "@reintersect/effect/errors";
  import { Toaster } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { Duration, Effect } from "effect";
  import { onDestroy } from "svelte";
  import { COMPLETE, ERRORED, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import { installFakeBackend } from "$lib/story/fakeBackend";
  import { Pace } from "$lib/story/fakeBackend/pace.svelte";
  import { rpcRoute } from "$lib/story/fakeBackend/rpcFraming";
  import ConversionTransitionBanner from "./ConversionTransitionBanner.svelte";

  type TransitionScenario =
    | "open"
    | "soon"
    | "lastDay"
    | "member"
    | "host"
    | "loading"
    | "error"
    | "empty";

  type ChoiceOutcome = "success" | "fails" | "closed";

  interface Props {
    scenario?: TransitionScenario;
    outcome?: ChoiceOutcome;
    provider?: ConnectChatProvider;
    channelName?: string | null;
    channelKind?: ConnectChatChannelKind;
    workspaceName?: string;
  }

  const {
    scenario = "open",
    outcome = "success",
    provider = "slack",
    channelName = "launch-planning",
    channelKind = "text",
    workspaceName = "Rocicorp",
  }: Props = $props();

  const TEAM_ID = "team-rocicorp-launch";
  const JOINED_AT = Date.UTC(2026, 8, 24);
  const STORY_NOW = Date.now();

  const REMAINING = {
    open: Duration.days(23),
    soon: Duration.days(4),
    lastDay: Duration.hours(5),
  };

  const peerBase = {
    status: "active",
    statusReason: null,
    avatarUrl: null,
    chatChannelName: null,
    chatChannelKind: null,
    convertedFromPeerId: null,
    transitionEndsAt: null,
    joinedAt: JOINED_AT,
    disconnectedAt: null,
    createdAt: JOINED_AT,
    updatedAt: JOINED_AT,
  } as const;

  const hostPeer = {
    ...peerBase,
    id: "peer-northwind-host",
    kind: "reintersect",
    role: "host",
    displayName: "Northwind",
    organizationId: "organization-northwind",
  } as const;

  const chatPeer = $derived({
    ...peerBase,
    id: `peer-rocicorp-${provider}`,
    kind: provider,
    role: "peer",
    displayName: workspaceName,
    organizationId: null,
    chatChannelName: channelName,
    chatChannelKind: channelKind,
  } as const);

  let chosen = $state(false);

  const remaining = $derived(
    REMAINING[scenario === "soon" || scenario === "lastDay" ? scenario : "open"],
  );
  const ownPeer = $derived({
    ...peerBase,
    id: "peer-rocicorp-copy",
    kind: "reintersect",
    role: "peer",
    displayName: "Rocicorp",
    organizationId: "organization-story",
    convertedFromPeerId: chatPeer.id,
    transitionEndsAt: chosen ? null : STORY_NOW + Duration.toMillis(remaining),
  } as const);
  const peers = $derived([hostPeer, chatPeer, ownPeer]);
  const membership = $derived({
    id: "member-story",
    role: scenario === "member" ? "member" : "owner",
  });

  const connectionFor = () => {
    if (scenario === "empty") return undefined;
    if (scenario === "host") {
      return { ...hostPeer, connection: { peers }, convertedFromPeer: undefined };
    }

    return { ...ownPeer, connection: { peers }, convertedFromPeer: chatPeer };
  };

  const view = (queryName: string | undefined) => {
    if (scenario === "loading") return { current: undefined, details: UNKNOWN };
    if (scenario === "error") return { current: undefined, details: ERRORED };
    if (queryName === "people.meMember") return { current: membership, details: COMPLETE };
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
        ChooseConversionPath: ({ choice }) => {
          if (outcome === "fails") return Effect.die("The story backend dropped the choice");
          if (outcome === "closed") return Effect.fail(new ConnectConversionClosedError());

          return Effect.sync(() => {
            chosen = true;

            return { choice };
          });
        },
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
  <main class="flex min-h-64 flex-col bg-background p-4 text-foreground sm:p-6 lg:p-8">
    <ConversionTransitionBanner teamId={TEAM_ID} class="mb-4" />
    <div class="h-24 rounded-t-lg bg-muted/60 sm:h-32"></div>
    <h1 class="pt-3 pl-2 text-[22px] font-semibold leading-none tracking-[-0.02em] sm:pl-3">
      Northwind
    </h1>
  </main>
</QueryClientProvider>
<Toaster />
