<script module lang="ts">
  import type { StoryZeroMutation, StoryZeroView } from "$lib/components/agents/storyZero";
  import { COMPLETE, setStoryZero } from "$lib/components/agents/storyZero";
  import { SETTINGS_STORY_TEAM } from "./settingsStoryFixtures";

  export type SettingsStoryViewFor = (
    queryName: string | undefined,
    args: unknown,
  ) => StoryZeroView | undefined;

  export type SettingsStoryRole = "owner" | "member";

  const STORY_MEMBER_ID = "member-ada";
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import { Toaster } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { setContext } from "svelte";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import PrimitiveStoryFrame from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";

  interface Props {
    children: Snippet;
    viewFor: SettingsStoryViewFor;
    mutate: (mutation: StoryZeroMutation) => Promise<void>;
    role: SettingsStoryRole;
    theme?: StoryTheme;
  }

  const { children, viewFor, mutate, role, theme }: Props = $props();

  const session = {
    memberId: STORY_MEMBER_ID,
    orgId: "organization-story",
    userId: "user-ada",
  };

  const circleView = () => ({
    current: { ...SETTINGS_STORY_TEAM, visibility: "private", external: false, teamMembers: [] },
    details: COMPLETE,
  });

  const memberView = () => ({
    current: {
      id: "team-member-ada",
      teamId: SETTINGS_STORY_TEAM.id,
      memberId: STORY_MEMBER_ID,
      role,
      notificationMode: "relevant",
      notificationsMutedAt: null,
      notificationsMutedUntil: null,
    },
    details: COMPLETE,
  });

  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { enabled: false, retry: false, staleTime: Number.POSITIVE_INFINITY },
      mutations: { retry: false },
    },
  });

  const fallbackView = (queryName: string | undefined) => {
    if (queryName === "circles.findBySlug") return circleView();
    if (queryName === "circles.meMember") return memberView();

    return { current: undefined, details: COMPLETE };
  };

  setContext(AUTH_CTX_KEY, {
    ...session,
    featurebaseHash: undefined,
    featurebaseToken: undefined,
    intercomHash: undefined,
    intercomToken: undefined,
    meilisearchToken: undefined,
    usesPublicEmailDomain: false,
    activeSubscription: undefined,
    subscriptions: [],
  });
  setStoryZero(
    (queryName, args) => viewFor(queryName, args) ?? fallbackView(queryName),
    (mutation) => mutate(mutation),
    session,
  );
</script>

<QueryClientProvider client={queryClient}>
  <PrimitiveStoryFrame {theme} width="main" class="max-w-none">
    {@render children()}
  </PrimitiveStoryFrame>
  <Toaster />
</QueryClientProvider>
