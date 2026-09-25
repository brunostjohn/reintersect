<script lang="ts">
  import type { TeamNotificationMode } from "@reintersect/zero/mutations";
  import type { Snippet } from "svelte";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { setContext } from "svelte";
  import { COMPLETE, ERRORED, setStoryZero } from "$lib/components/agents/storyZero";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";

  interface StoryMember {
    readonly notificationMode: TeamNotificationMode;
    readonly mutedUntil?: number | null;
  }

  interface Props {
    children: Snippet;
    member: "error" | StoryMember;
  }

  const { children, member }: Props = $props();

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

  const memberView = () => {
    if (member === "error") return { current: undefined, details: ERRORED };

    return {
      current: {
        id: "team-member-story",
        role: "member",
        notificationMode: member.notificationMode,
        notificationsMutedAt: member.mutedUntil === undefined ? null : MUTED_AT,
        notificationsMutedUntil: member.mutedUntil ?? null,
      },
      details: COMPLETE,
    };
  };

  setContext(AUTH_CTX_KEY, { memberId: "member-story" });
  setContext(MUTATION_REPORTER_KEY, () => undefined);
  setStoryZero((queryName) => {
    if (queryName === "circles.meMember") return memberView();

    return { current: STORY_CIRCLE, details: COMPLETE };
  });
</script>

<main class="min-h-screen bg-background text-foreground">
  <QueryClientProvider client={queryClient}>{@render children()}</QueryClientProvider>
</main>
