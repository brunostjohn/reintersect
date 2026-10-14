<script lang="ts">
  import { SettableCircleJoinPolicySchema } from "@reintersect/effect/schema";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { Option, Schema } from "effect";
  import { setContext } from "svelte";
  import { COMPLETE, type StoryZeroMutation, setStoryZero } from "$lib/components/agents/storyZero";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import { STORY_SESSION, storyMembership } from "$lib/components/circlesAll/circlesStoryFixtures";
  import CircleSettingsAccess from "./CircleSettingsAccess.svelte";

  interface Props {
    access?: "open" | "default" | "everyone" | "private" | "member";
  }

  const { access = "open" }: Props = $props();

  const SLUG = "launch";

  let picked = $state<"open" | "default" | null>(null);

  const joinPolicy = $derived(
    picked ?? (access === "default" || access === "everyone" ? access : "open"),
  );
  const membership = $derived(
    storyMembership({
      slug: SLUG,
      name: access === "everyone" ? "General" : "Launch",
      emoji: access === "everyone" ? "💬" : "🚀",
      visibility: access === "private" ? "private" : "public",
    }),
  );
  const decodeJoinPolicy = Schema.decodeUnknownOption(
    Schema.Struct({ joinPolicy: SettableCircleJoinPolicySchema }),
  );

  const mutate = ({ mutatorName, args }: StoryZeroMutation) => {
    if (mutatorName === "team.setJoinPolicy") {
      picked = Option.match(decodeJoinPolicy(args), {
        onNone: () => picked,
        onSome: (decoded) => decoded.joinPolicy,
      });
    }

    return Promise.resolve();
  };

  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

  const team = $derived({ ...membership.team, joinPolicy, teamMembers: [], bookmarks: [] });

  setContext(AUTH_CTX_KEY, STORY_SESSION);
  setStoryZero((queryName) => {
    if (queryName === "circles.findBySlug" || queryName === "circles.thisCircle") {
      return { current: team, details: COMPLETE };
    }
    if (queryName === "circles.meMember") {
      return {
        current: { ...membership, role: access === "member" ? "member" : "admin" },
        details: COMPLETE,
      };
    }

    return { current: undefined, details: COMPLETE };
  }, mutate);
</script>

<QueryClientProvider client={queryClient}>
  <div class="min-h-screen bg-background text-foreground">
    <CircleSettingsAccess slug={SLUG} />
  </div>
</QueryClientProvider>
