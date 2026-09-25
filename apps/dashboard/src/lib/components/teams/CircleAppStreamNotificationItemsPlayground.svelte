<script lang="ts">
  import type { ZeroMutationErrorReporter } from "@reintersect/zero-svelte";
  import { DropdownContextMenu, setIsPhoneContext } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { setContext } from "svelte";
  import { SvelteMap } from "svelte/reactivity";
  import { COMPLETE, ERRORED, UNKNOWN } from "$lib/components/agents/storyZero";
  import { ZERO_CONTEXT_KEY } from "$lib/components/zero";
  import CircleAppStreamNotificationItems from "./CircleAppStreamNotificationItems.svelte";

  interface StoryStream {
    readonly id: string;
    readonly name: string;
    readonly avatarKey: string | null;
    readonly avatarUrl: string | null;
    readonly avatarToolkitSlug: string | null;
    readonly createdAt: number;
    readonly revokedAt: number | null;
    readonly subscriptions:
      | { readonly subscribed: boolean; readonly lastSeenAt: number | null }
      | undefined;
  }

  type StoryStreamsState = "loading" | "error" | ReadonlyArray<StoryStream>;

  interface SubscriptionRequest {
    readonly mutator: { readonly mutatorName: string };
    readonly args: { readonly appStreamId: string };
  }

  interface Props {
    streams: StoryStreamsState;
  }

  const { streams }: Props = $props();

  const queryClient = new QueryClient();
  const session = { memberId: "member-story", orgId: "org-story", userId: "user-story" };
  const subscribedOverrides = new SvelteMap<string, boolean>();

  const withOverrides = (rows: ReadonlyArray<StoryStream>) =>
    rows.map((stream) => {
      const subscribed = subscribedOverrides.get(stream.id);

      if (subscribed === undefined) return stream;

      return { ...stream, subscriptions: { subscribed, lastSeenAt: null } };
    });

  const streamsView = () => {
    if (streams === "loading") return { current: undefined, details: UNKNOWN };
    if (streams === "error") return { current: [], details: ERRORED };

    return { current: withOverrides(streams), details: COMPLETE };
  };

  setIsPhoneContext();
  setContext<ZeroMutationErrorReporter>(Symbol.for("zero-mutation-reporter"), () => undefined);
  setContext(ZERO_CONTEXT_KEY, {
    clientID: "storybook",
    context: session,
    current: {},
    destroyView: () => undefined,
    mutateRaw: ({ mutator, args }: SubscriptionRequest) => {
      subscribedOverrides.set(args.appStreamId, mutator.mutatorName === "appStream.subscribe");

      const settled = Promise.resolve({ type: "success" });

      return { client: settled, server: settled };
    },
    // biome-ignore lint/complexity/useMaxParams: matches the Zero materialize boundary
    materialize: (
      _query: unknown,
      _refetch: () => void,
      _options: unknown,
      _args: unknown,
      queryName: string | undefined,
    ) => ({
      get current() {
        return queryName === "appStreams.forCircle" ? streamsView().current : undefined;
      },
      get details() {
        return queryName === "appStreams.forCircle" ? streamsView().details : UNKNOWN;
      },
      destroy: () => undefined,
      updateTTL: () => undefined,
    }),
  });
</script>

<QueryClientProvider client={queryClient}>
  <div class="min-h-72 bg-background p-6 text-foreground">
    <DropdownContextMenu.Root dropdownOpen>
      <DropdownContextMenu.Area>
        <DropdownContextMenu.Button>Notification settings</DropdownContextMenu.Button>
      </DropdownContextMenu.Area>
      <DropdownContextMenu.Content mobileAccessibleLabel="Notification settings">
        <DropdownContextMenu.Item>
          <span>Mute circle</span>
        </DropdownContextMenu.Item>
        <CircleAppStreamNotificationItems teamId="team-story" teamSlug="design-systems" />
      </DropdownContextMenu.Content>
    </DropdownContextMenu.Root>
  </div>
</QueryClientProvider>
