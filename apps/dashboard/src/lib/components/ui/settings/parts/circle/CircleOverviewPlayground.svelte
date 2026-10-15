<script lang="ts">
  import type { Snippet } from "svelte";
  import type { ConnectSettingsOwnPeer } from "$lib/components/connect/types";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { setContext } from "svelte";
  import { COMPLETE, setStoryZero } from "$lib/components/agents/storyZero";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";

  interface Props {
    children: Snippet;
    name?: string;
    emoji?: string;
    visibility?: "public" | "private";
    joinPolicy?: "open" | "default" | "everyone";
    external?: boolean;
    connection?: ConnectSettingsOwnPeer;
    admin?: boolean;
    otherMemberCount?: number;
  }

  const {
    children,
    name = "Design systems",
    emoji = "🎛️",
    visibility = "public",
    joinPolicy = "open",
    external = false,
    connection,
    admin = true,
    otherMemberCount = 2,
  }: Props = $props();

  const SESSION = { memberId: "member-story", orgId: "organization-story", userId: "user-story" };
  const MUTATION_REPORTER_KEY = Symbol.for("zero-mutation-reporter");
  const role = $derived(admin ? "owner" : "member");

  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

  const viewFor = (queryName: string | undefined) => {
    if (queryName === "circles.thisCircle" || queryName === "circles.findBySlug") {
      return {
        current: {
          id: "team-story",
          slug: "design-systems",
          teamMembers: [],
          name,
          emoji,
          visibility,
          joinPolicy,
          external,
        },
        details: COMPLETE,
      };
    }
    if (queryName === "connect.forCircle") return { current: connection, details: COMPLETE };
    if (queryName === "appStreams.forCircle") return { current: [], details: COMPLETE };
    if (queryName === "circles.memberPage")
      return {
        current: Array.from({ length: otherMemberCount }, (_, index) => ({
          id: `member-${index}`,
          joinedAt: 1,
        })),
        details: COMPLETE,
      };
    if (queryName === "people.meMember") {
      return { current: { id: SESSION.memberId, role }, details: COMPLETE };
    }
    if (queryName === "circles.meMember") {
      return {
        current: {
          id: "team-member-story",
          teamId: "team-story",
          role,
          joinedAt: 1,
          notificationMode: "relevant",
          notificationsMutedAt: null,
          notificationsMutedUntil: null,
        },
        details: COMPLETE,
      };
    }

    return { current: undefined, details: COMPLETE };
  };

  setContext(AUTH_CTX_KEY, SESSION);
  setContext(MUTATION_REPORTER_KEY, () => undefined);
  setStoryZero(viewFor, () => Promise.resolve());
</script>

<main class="min-h-screen bg-background text-foreground">
  <QueryClientProvider client={queryClient}>{@render children()}</QueryClientProvider>
</main>
