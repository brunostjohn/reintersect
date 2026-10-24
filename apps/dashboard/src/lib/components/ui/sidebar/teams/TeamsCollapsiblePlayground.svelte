<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { queries } from "@reintersect/zero";
  import { Sidebar, setIsPhoneContext } from "@reintersect/ui";
  import { setContext } from "svelte";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import ActivityViewport from "$lib/components/ui/sidebar/ActivityViewport.svelte";
  import SidebarSection from "$lib/components/ui/sidebar/SidebarSection.svelte";
  import { ZERO_CONTEXT_KEY } from "$lib/components/zero";
  import { useSidebarSections } from "$lib/preferences";
  import { provideCircleActivityVisit } from "$lib/stores/circleActivityVisit.svelte";
  import { provideCircleFeedPageSize } from "$lib/stores/circleFeedPageSize";
  import { readStateFixture, teamHeadFixture } from "$lib/story/turnStateFixtures";
  import TeamsCollapsible from "./TeamsCollapsible.svelte";
  import TeamsEmptyState from "./TeamsEmptyState.svelte";
  import TeamsError from "./TeamsError.svelte";
  import TeamsSkeleton from "./TeamsSkeleton.svelte";

  interface Props {
    state?: "populated" | "loading" | "error" | "empty";
    scrollable?: boolean;
    longNames?: boolean;
  }

  const { state = "populated", scrollable = false, longNames = false }: Props = $props();

  const SESSION = { memberId: "member-story", orgId: "organization-story", userId: "user-story" };
  type AmbientActivityRows = NonNullable<
    QueryResultType<typeof queries.circles.unseenActivityByPost>
  >;

  const CIRCLES = [
    { slug: "product", name: "Product", emoji: "🌱", unread: 3, ambient: false, muted: false },
    { slug: "design", name: "Design", emoji: "🎨", unread: 0, ambient: true, muted: false },
    {
      slug: "engineering",
      name: "Engineering",
      emoji: "🔧",
      unread: 0,
      ambient: false,
      muted: false,
    },
    { slug: "general", name: "General", emoji: "💬", unread: 2, ambient: true, muted: true },
    { slug: "random", name: "Random", emoji: "🎲", unread: 0, ambient: false, muted: true },
  ];
  const circles = $derived(
    Array.from({ length: scrollable ? 4 : 1 }, (_, group) =>
      CIRCLES.map((circle) => ({
        ...circle,
        slug: `${circle.slug}-${group}`,
        name: `${circle.name}${group === 0 ? "" : ` ${group + 1}`}${longNames ? " planning and cross-team collaboration" : ""}`,
      })),
    ).flat(),
  );

  setContext(AUTH_CTX_KEY, SESSION);
  setIsPhoneContext();
  provideCircleFeedPageSize();
  provideCircleActivityVisit();
  useSidebarSections().bindUser(SESSION.userId);

  const mutationResult = () => ({
    client: Promise.resolve({ type: "success" }),
    server: Promise.resolve({ type: "success" }),
  });

  const unseenActivityRows = (teamId: string): AmbientActivityRows => {
    const postId = `post-${teamId}`;
    const activityId = `activity-${teamId}`;

    return [
      {
        id: `feed-${teamId}`,
        teamId,
        postId,
        sortPath: "00000000",
        activitySortPath: activityId,
        subscribers: undefined,
        activity: {
          id: activityId,
          createdAt: 1,
          teamId,
          postId,
          replyId: null,
          actorId: "member-other",
        },
      },
    ];
  };

  const materializedCircleQueryResult = (
    queryName: string | undefined,
    args: { teamId?: string; teamSlug?: string } | undefined,
  ) => {
    if (queryName === "circles.unseenActivityByPost") {
      return unseenActivityRows(args?.teamId ?? "team-story");
    }
    if (queryName === "circles.meMember") {
      return {
        teamId: args?.teamSlug,
        ...readStateFixture({ id: `team-member-${args?.teamSlug}` }),
        role: "member",
      };
    }
  };

  // biome-ignore lint/complexity/useMaxParams: matches the Zero materialize boundary
  const materialize = (
    _query: unknown,
    _refetch: () => void,
    _options: unknown,
    args: { teamId?: string; teamSlug?: string } | undefined,
    queryName: string | undefined,
  ) => ({
    current: materializedCircleQueryResult(queryName, args),
    details: { type: "complete" },
    destroy: () => undefined,
    updateTTL: () => undefined,
  });

  setContext(ZERO_CONTEXT_KEY, {
    clientID: "storybook",
    context: SESSION,
    current: {
      preload: () => ({ complete: Promise.resolve(), cleanup: () => undefined }),
    },
    mutate: mutationResult,
    destroyView: () => undefined,
    materialize,
  });
</script>

<div class="w-72 bg-background p-2 text-foreground">
  <Sidebar.Provider class="min-h-0 max-h-64 flex-col">
    <ActivityViewport>
      <SidebarSection sectionKey="circles" label="Circles">
        <Sidebar.Menu>
          {#if state === "loading"}
            <TeamsSkeleton />
          {:else if state === "error"}
            <TeamsError onRetry={() => undefined} />
          {:else if state === "empty"}
            <TeamsEmptyState isAdmin={false} onClickCreateCircle={() => undefined} />
          {:else}
            {#each circles as circle (circle.slug)}
              <TeamsCollapsible
                isOwner={false}
                lastSeenActivityId={null}
                chatReadEntryId={null}
                notificationCount={circle.unread}
                notificationMode="all"
                notificationsMutedAt={circle.muted ? 1 : null}
                notificationsMutedUntil={null}
                team={{
                  id: circle.slug,
                  createdAt: 1,
                  slug: circle.slug,
                  name: circle.name,
                  emoji: circle.emoji,
                  description: null,
                  image: null,
                  imageTransformedAt: null,
                  visibility: circle.slug.startsWith("engineering") ? "private" : "public",
                  joinPolicy: "open",
                  external: false,
                  agentLevel: null,
                  orgId: SESSION.orgId,
                  kind: "posts",
                  ...teamHeadFixture({
                    id: circle.slug,
                    postCount: 1,
                    eventCount: 1,
                    createdAt: 1,
                  }),
                  messageBoardActivity: circle.ambient
                    ? {
                        id: `activity-${circle.slug}`,
                        teamId: circle.slug,
                        postId: `post-${circle.slug}`,
                        replyId: null,
                        actorId: "member-other",
                        createdAt: 1,
                      }
                    : undefined,
                }}
              />
            {/each}
          {/if}
        </Sidebar.Menu>
      </SidebarSection>
    </ActivityViewport>
  </Sidebar.Provider>
</div>
