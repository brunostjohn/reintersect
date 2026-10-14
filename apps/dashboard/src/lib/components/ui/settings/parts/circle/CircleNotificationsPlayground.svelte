<script lang="ts">
  import type { TeamNotificationMode } from "@reintersect/zero/mutations";
  import type { Snippet } from "svelte";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { setContext } from "svelte";
  import { SvelteMap } from "svelte/reactivity";
  import { COMPLETE, ERRORED } from "$lib/components/agents/storyZero";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import { ZERO_CONTEXT_KEY } from "$lib/components/zero";

  interface StoryMember {
    readonly notificationMode: TeamNotificationMode;
    readonly mutedUntil?: number | null;
  }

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

  interface SubscriptionRequest {
    readonly mutator: { readonly mutatorName: string };
    readonly args: { readonly appStreamId: string };
  }

  interface Props {
    children: Snippet;
    member: "error" | StoryMember;
    streams?: ReadonlyArray<StoryStream>;
  }

  const { children, member, streams = [] }: Props = $props();

  const MUTATION_REPORTER_KEY = Symbol.for("zero-mutation-reporter");
  const MUTED_AT = Date.now() - 60 * 60 * 1000;
  const STORY_CIRCLE = {
    id: "team-story",
    emoji: "🎛️",
    name: "Design systems",
    slug: "design-systems",
    visibility: "private",
    teamMembers: [],
  };

  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const subscribedOverrides = new SvelteMap<string, boolean>();

  const memberView = () => {
    if (member === "error") return { current: undefined, details: ERRORED };

    return {
      current: {
        id: "team-member-story",
        teamId: STORY_CIRCLE.id,
        role: "member",
        notificationMode: member.notificationMode,
        notificationsMutedAt: member.mutedUntil === undefined ? null : MUTED_AT,
        notificationsMutedUntil: member.mutedUntil ?? null,
      },
      details: COMPLETE,
    };
  };

  const streamsView = () => ({
    current: streams.map((stream) => {
      const subscribed = subscribedOverrides.get(stream.id);

      if (subscribed === undefined) return stream;

      return { ...stream, subscriptions: { subscribed, lastSeenAt: null } };
    }),
    details: COMPLETE,
  });

  const viewFor = (queryName: string | undefined) => {
    if (queryName === "circles.meMember") return memberView();
    if (queryName === "appStreams.forCircle") return streamsView();

    return { current: STORY_CIRCLE, details: COMPLETE };
  };

  setContext(AUTH_CTX_KEY, { memberId: "member-story" });
  setContext(MUTATION_REPORTER_KEY, () => undefined);
  setContext(ZERO_CONTEXT_KEY, {
    clientID: "storybook",
    context: { memberId: "member-story", orgId: "organization-story", userId: "user-story" },
    current: { preload: () => ({ cleanup: () => undefined, complete: Promise.resolve() }) },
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
        return viewFor(queryName).current;
      },
      get details() {
        return viewFor(queryName).details;
      },
      destroy: () => undefined,
      updateTTL: () => undefined,
    }),
  });
</script>

<main class="min-h-screen bg-background text-foreground">
  <QueryClientProvider client={queryClient}>{@render children()}</QueryClientProvider>
</main>
