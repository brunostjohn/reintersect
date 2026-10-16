<script lang="ts">
  import { Sidebar, setIsPhoneContext } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { setContext, untrack } from "svelte";
  import { COMPLETE, ERRORED, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import {
    STORY_ACTIVE,
    STORY_PINNED,
    STORY_QUIET,
    STORY_SESSION,
    type StoryCircle,
    storyCircleMenu,
    storyMembership,
    storyMention,
    storyParticipant,
    storyWaiting,
  } from "$lib/components/circlesAll/circlesStoryFixtures";
  import ActivityViewport from "$lib/components/ui/sidebar/ActivityViewport.svelte";
  import { useSidebarSections } from "$lib/preferences";
  import { useCircleLists } from "$lib/preferences/circleLists.svelte";
  import { provideCircleActivityVisit } from "$lib/stores/circleActivityVisit.svelte";
  import { provideCircleFeedPageSize } from "$lib/stores/circleFeedPageSize";
  import Teams from "./Teams.svelte";

  interface Props {
    state?:
      | "fits"
      | "capped"
      | "active-hidden"
      | "external-pinned"
      | "new-member"
      | "loading"
      | "error"
      | "empty";
    admin?: boolean;
  }

  const { state = "capped", admin = true }: Props = $props();

  const FEW: ReadonlyArray<StoryCircle> = [
    { slug: "product", name: "Product", emoji: "🌱", news: true },
    { slug: "design", name: "Design", emoji: "🎨", visibility: "public" },
    { slug: "general", name: "General", emoji: "💬", visibility: "public" },
  ];

  const EVERYONES: StoryCircle = {
    slug: "general",
    name: "General",
    emoji: "💬",
    visibility: "public",
    joinPolicy: "everyone",
    activeHoursAgo: 1,
  };

  const OPEN: ReadonlyArray<StoryCircle> = [
    { slug: "announcements", name: "Announcements", emoji: "📣", activeHoursAgo: 30 },
    { slug: "podcast", name: "Podcast", emoji: "🎧", activeHoursAgo: 4 },
    { slug: "climbing", name: "Climbing", emoji: "🧗", activeHoursAgo: 8 },
    { slug: "book-club", name: "Book club", emoji: "📚", activeHoursAgo: 60 },
    { slug: "random", name: "Random", emoji: "🎲", activeHoursAgo: 2 },
    { slug: "office", name: "Dublin office", emoji: "🏢", activeHoursAgo: 90 },
  ].map((circle) => ({ ...circle, visibility: "public" as const, joined: false }));

  const circles = $derived.by((): ReadonlyArray<StoryCircle> => {
    if (state === "fits") return FEW;
    if (state === "new-member") return [EVERYONES, ...OPEN];
    if (state === "external-pinned") {
      return [
        ...STORY_PINNED,
        { slug: "partner", name: "Partner", emoji: "🤝", external: true, pin: "a9" },
      ];
    }
    if (state === "empty" || state === "loading" || state === "error") return [];

    return [
      ...STORY_PINNED,
      ...STORY_ACTIVE,
      { slug: "operations", name: "Operations", emoji: "📦", visitedDaysAgo: 12, news: true },
      ...STORY_QUIET,
    ];
  });
  const memberships = $derived(circles.map(storyMembership));
  const menu = $derived(storyCircleMenu({ memberships, admin }));

  const membershipsView = () => {
    if (state === "loading") return { current: undefined, details: UNKNOWN };
    if (state === "error") return { current: undefined, details: ERRORED };

    return { current: memberships, details: COMPLETE };
  };

  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });

  setContext(AUTH_CTX_KEY, STORY_SESSION);
  setIsPhoneContext();
  provideCircleFeedPageSize();
  provideCircleActivityVisit();
  useSidebarSections().bindUser(STORY_SESSION.userId);
  useCircleLists().setActiveHidden(untrack(() => state === "active-hidden"));
  setStoryZero((queryName, args) => {
    if (queryName === "circles.myCircles") return membershipsView();
    if (queryName === "circles.thisCircle") {
      return { current: menu.thisCircle(args), details: COMPLETE };
    }
    if (queryName === "circles.meMember") {
      return { current: menu.meMember(args), details: COMPLETE };
    }
    if (queryName === "favourites.mine") return { current: [], details: COMPLETE };
    if (queryName === "circles.waitingOnMe") {
      return { current: [storyWaiting("pricing", "Pricing page sign-off")], details: COMPLETE };
    }
    if (queryName === "circles.myUnreadMentions") {
      return {
        current: [storyMention(state === "new-member" ? "random" : "hiring")],
        details: COMPLETE,
      };
    }
    if (queryName === "circles.recentParticipants") {
      return {
        current: [
          storyParticipant("podcast", "member-fabia", "Fabia"),
          storyParticipant("podcast", "member-kai", "Kai"),
          storyParticipant("general", "member-kai", "Kai"),
          storyParticipant("climbing", "member-ada", "Ada"),
        ],
        details: COMPLETE,
      };
    }
    if (queryName === "people.myPeople") {
      return {
        current: [{ id: "member-fabia", fromChatMessages: { id: "dm-fabia" } }],
        details: COMPLETE,
      };
    }
    if (queryName === "people.meMember") {
      return {
        current: { id: STORY_SESSION.memberId, role: admin ? "owner" : "member" },
        details: COMPLETE,
      };
    }

    return { current: undefined, details: COMPLETE };
  });
</script>

<QueryClientProvider client={queryClient}>
  <div class="w-72 bg-background p-2 text-foreground">
    <Sidebar.Provider class="min-h-0 max-h-[36rem] flex-col">
      <ActivityViewport>
        <Teams />
      </ActivityViewport>
    </Sidebar.Provider>
  </div>
</QueryClientProvider>
