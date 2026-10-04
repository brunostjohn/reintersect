<script lang="ts">
  import type { Snippet } from "svelte";
  import type { ConnectSettingsOwnPeer } from "./types";
  import { ConnectRPC } from "@reintersect/backend/client";
  import { ConnectDisabledError } from "@reintersect/effect/errors";
  import { setIsPhoneContext, Toaster, Tooltip } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { Effect } from "effect";
  import { onDestroy } from "svelte";
  import { COMPLETE, ERRORED, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import { installFakeBackend } from "$lib/story/fakeBackend";
  import { Pace } from "$lib/story/fakeBackend/pace.svelte";
  import { rpcRoute } from "$lib/story/fakeBackend/rpcFraming";
  import {
    STORY_CIRCLE,
    STORY_INVITE_URL,
    STORY_READ_ONLY_URL,
  } from "./connectSettingsStoryFixtures";

  type StoryConnectionState = "loading" | "error" | "empty" | ConnectSettingsOwnPeer;

  interface Props {
    connection?: StoryConnectionState;
    failing?: boolean;
    linkPending?: boolean;
    children: Snippet;
  }

  const { connection = "empty", failing = false, linkPending = false, children }: Props = $props();

  const pace = new Pace("realistic");
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });

  function answer<A>(value: A) {
    return failing ? Effect.fail(new ConnectDisabledError()) : Effect.succeed(value);
  }

  const connectionView = (state: StoryConnectionState) => {
    if (state === "loading") return { current: undefined, details: UNKNOWN };
    if (state === "error") return { current: undefined, details: ERRORED };
    if (state === "empty") return { current: undefined, details: COMPLETE };

    return { current: state, details: COMPLETE };
  };

  setIsPhoneContext();
  setStoryZero((queryName) =>
    queryName === "connect.forCircle"
      ? connectionView(connection)
      : { current: STORY_CIRCLE, details: COMPLETE },
  );

  const uninstall = installFakeBackend({
    pace,
    rpc: {
      "/rpc/connect": rpcRoute(ConnectRPC)({
        CreateConnection: () =>
          answer({
            connectionId: "connection-story",
            inviteToken: "cj2k9x7qv4m8s1p6",
            inviteUrl: STORY_INVITE_URL,
          }),
        CreateInvite: () => answer({ token: "cj2k9x7qv4m8s1p6", url: STORY_INVITE_URL }),
        GetReadOnlyLink: () =>
          linkPending
            ? Effect.async<{ readonly readOnlyUrl: string }>(() => undefined)
            : answer({ readOnlyUrl: STORY_READ_ONLY_URL }),
        RotateLink: () => answer({ readOnlyUrl: `${STORY_READ_ONLY_URL}r` }),
        Disconnect: ({ peerId }) => answer({ peerId }),
        RetryDeliveries: () => answer({ retried: 2 }),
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
  <Tooltip.Provider>
    <main class="min-h-screen bg-background text-foreground">
      {@render children()}
    </main>
  </Tooltip.Provider>
</QueryClientProvider>
<Toaster />
