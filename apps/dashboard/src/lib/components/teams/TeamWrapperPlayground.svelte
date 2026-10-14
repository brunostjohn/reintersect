<script lang="ts">
  import { setIsPhoneContext, Tooltip } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { setContext } from "svelte";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import { ZERO_CONTEXT_KEY } from "$lib/components/zero";
  import {
    STORY_COMPLETE,
    STORY_ERRORED,
    STORY_UNKNOWN,
    STORY_ZERO_SESSION,
  } from "$lib/components/zero/storyZero";
  import { setActiveCircleContext } from "$lib/stores/activeCircle.svelte";
  import TeamWrapper from "./TeamWrapper.svelte";

  interface Props {
    circleSlug?: string;
    state:
      | "loading"
      | "error"
      | "empty"
      | "cached"
      | "detail-incomplete"
      | "populated"
      | "bookmarked"
      | "detail-error-with-data";
  }

  const { circleSlug = "product", state }: Props = $props();

  const circle = $derived({
    id: `team-story-${circleSlug}`,
    slug: circleSlug,
    name: circleSlug === "design" ? "Design" : "Product",
    emoji: "🧭",
    image: null,
    description: null,
    visibility: "public",
  });
  const fullCircle = $derived({
    ...circle,
    name: `${circle.name} updated`,
    bookmarks:
      state === "bookmarked"
        ? [
            {
              id: `bookmark-story-${circleSlug}`,
              teamId: circle.id,
              addedByMemberId: STORY_ZERO_SESSION.memberId,
              parentId: null,
              kind: "link" as const,
              name: "Reintersect",
              href: "https://reintersect.com",
              emoji: null,
              position: "a0",
              createdAt: Date.UTC(2026, 8, 1),
              updatedAt: Date.UTC(2026, 8, 1),
            },
          ]
        : [],
    teamMembers:
      state === "detail-incomplete"
        ? []
        : [
            {
              id: "team-member-story",
              memberId: "member-story",
              member: {
                id: "member-story",
                user: {
                  firstName: "Ada",
                  lastName: "Lovelace",
                  name: "Ada Lovelace",
                  image: null,
                },
              },
            },
          ],
  });
  const queryClient = new QueryClient();
  const mutationReporterKey = Symbol.for("zero-mutation-reporter");
  const cachedSummaryStates = new Set<Props["state"]>([
    "cached",
    "error",
    "populated",
    "detail-error-with-data",
  ]);
  const detailStates = new Set<Props["state"]>([
    "detail-incomplete",
    "populated",
    "bookmarked",
    "detail-error-with-data",
  ]);
  const detailStatusByState = {
    loading: STORY_UNKNOWN,
    error: STORY_ERRORED,
    empty: STORY_COMPLETE,
    cached: STORY_UNKNOWN,
    "detail-incomplete": STORY_UNKNOWN,
    populated: STORY_COMPLETE,
    bookmarked: STORY_COMPLETE,
    "detail-error-with-data": STORY_ERRORED,
  };

  const viewFor = (queryName: string | undefined) => {
    if (queryName === "circles.myCircles") {
      return {
        current: cachedSummaryStates.has(state) ? [{ team: circle }] : [],
        details: state === "loading" ? STORY_UNKNOWN : STORY_COMPLETE,
      };
    }
    if (queryName === "circles.thisCircle") {
      return {
        current: detailStates.has(state) ? fullCircle : undefined,
        details: detailStatusByState[state],
      };
    }
    if (queryName === "circles.meMember") {
      return {
        current: {
          id: STORY_ZERO_SESSION.memberId,
          role: "member",
          notificationMode: "relevant",
          joinedAt: 1,
        },
        details: STORY_COMPLETE,
      };
    }
    if (queryName === "people.meMember") {
      return {
        current: {
          id: STORY_ZERO_SESSION.memberId,
          user: { firstName: "Story", lastName: "Member", name: "Story Member", image: null },
        },
        details: STORY_COMPLETE,
      };
    }
    return { current: [], details: STORY_COMPLETE };
  };

  setIsPhoneContext();
  setActiveCircleContext();
  setContext(AUTH_CTX_KEY, STORY_ZERO_SESSION);
  setContext(mutationReporterKey, () => undefined);
  setContext(ZERO_CONTEXT_KEY, {
    clientID: "storybook",
    context: STORY_ZERO_SESSION,
    current: {},
    destroyView: () => undefined,
    // biome-ignore lint/complexity/useMaxParams: matches Zero materialize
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

<QueryClientProvider client={queryClient}>
  <Tooltip.Provider>
    <main class="min-h-screen bg-background text-foreground">
      <TeamWrapper teamSlug={circleSlug}>
        <div class="rounded-xl border p-4">Circle content</div>
      </TeamWrapper>
    </main>
  </Tooltip.Provider>
</QueryClientProvider>
