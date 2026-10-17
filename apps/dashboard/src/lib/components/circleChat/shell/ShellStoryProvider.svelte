<script module lang="ts">
  import { Option, Schema } from "effect";

  const StoryArgs = Schema.Struct({
    teamId: Schema.optional(Schema.String),
    teamSlug: Schema.optional(Schema.String),
    circleSlug: Schema.optional(Schema.String),
    tab: Schema.optional(Schema.String),
  });

  const decodeStoryArgs = Schema.decodeUnknownOption(StoryArgs);
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import type { AppLogStoryState } from "$lib/components/circleChat/apps/appLogStoryFixtures";
  import type { ShellStoryState, storyTeam } from "./shellStoryFixtures";
  import { setCustomEmojiAdapter } from "@reintersect/tiptap-svelte";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { setContext, untrack } from "svelte";
  import {
    COMPLETE,
    ERRORED,
    type StoryZeroView,
    setStoryZero,
    UNKNOWN,
  } from "$lib/components/agents/storyZero";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import {
    APP_LOG_STORY_MOVED_POST,
    appLogStoryView,
  } from "$lib/components/circleChat/apps/appLogStoryFixtures";
  import { setStoryComposerContexts } from "$lib/components/circleChat/chat/storyComposerContexts";
  import { streamViewFor } from "$lib/components/circleChat/chat/streamStoryFixtures";
  import { provideZeroCitationData } from "$lib/components/editor/adapters/citationData";
  import { setNotificationReadContext } from "$lib/components/notifications/readContext.svelte";
  import { makeStoryCustomEmojiAdapter, STORY_CUSTOM_EMOJI } from "$lib/customEmoji";
  import { useSidebarSections } from "$lib/preferences";
  import { useCircleNavExpansion } from "$lib/preferences/circleNavExpansion.svelte";
  import { setSendKeyPreferencesContext } from "$lib/preferences/context";
  import { provideCircleActivityVisit } from "$lib/stores/circleActivityVisit.svelte";
  import { provideCircleFeedPageSize } from "$lib/stores/circleFeedPageSize";
  import { setIdleContext } from "$lib/stores/idle.svelte";
  import {
    STORY_SESSION,
    STORY_TEAM_MEMBERS,
    storyMember,
    storyNeedsMeRows,
    storyThisWeekRows,
  } from "./shellStoryFixtures";

  type StoryTeam = ReturnType<typeof storyTeam>;

  interface Props {
    state: ShellStoryState;
    circles: ReadonlyArray<StoryTeam>;
    needsMe?: Readonly<Record<string, number>>;
    thisWeek?: Readonly<Record<string, number>>;
    expanded?: Readonly<Record<string, boolean>>;
    appStreams?: ReadonlyArray<string>;
    peeking?: boolean;
    children: Snippet;
  }

  const {
    state,
    circles,
    needsMe = {},
    thisWeek = {},
    expanded = {},
    appStreams = [],
    peeking = false,
    children,
  }: Props = $props();

  const queryClient = new QueryClient();

  setContext(AUTH_CTX_KEY, STORY_SESSION);
  setIdleContext();
  setNotificationReadContext();
  setStoryComposerContexts();
  setCustomEmojiAdapter(makeStoryCustomEmojiAdapter(STORY_CUSTOM_EMOJI));
  setSendKeyPreferencesContext(STORY_SESSION.userId);
  provideCircleFeedPageSize();
  provideCircleActivityVisit();
  provideZeroCitationData();
  useSidebarSections().bindUser(STORY_SESSION.userId);

  const navExpansion = useCircleNavExpansion();

  navExpansion.bindUser(STORY_SESSION.userId);

  for (const [teamId, open] of Object.entries(untrack(() => expanded))) {
    navExpansion.setExpanded(teamId, open);
  }

  const teamFor = (decoded: typeof StoryArgs.Type | undefined) =>
    circles.find(
      ({ id, slug }) =>
        id === decoded?.teamId || slug === decoded?.teamSlug || slug === decoded?.circleSlug,
    );

  const conversationRows = (team: StoryTeam, tab: string | undefined) =>
    tab === "needsMe"
      ? storyNeedsMeRows(team.id, needsMe[team.slug] ?? 0)
      : storyThisWeekRows(team.id, thisWeek[team.slug] ?? 0);

  const listView = (rows: ReadonlyArray<unknown>) => {
    if (state === "loading") return { current: [], details: UNKNOWN };
    if (state === "error") return { current: [], details: ERRORED };
    if (state === "empty") return { current: [], details: COMPLETE };

    return { current: rows, details: COMPLETE };
  };

  const thisCircleView = (team: StoryTeam | undefined) => {
    if (state === "loading") return { current: undefined, details: UNKNOWN };
    if (state === "error" || team === undefined) return { current: undefined, details: ERRORED };

    const teamMembers = state === "empty" ? [] : STORY_TEAM_MEMBERS;

    return { current: { ...team, teamMembers, bookmarks: [] }, details: COMPLETE };
  };

  const memberCountView = (team: StoryTeam | undefined) => {
    if (state === "loading") return { current: [], details: UNKNOWN };
    if (state === "error" || team === undefined) return { current: [], details: ERRORED };

    const self = peeking ? [] : [{ ...storyMember(team.slug), member: null }];
    const others = state === "empty" ? [] : STORY_TEAM_MEMBERS;

    return { current: [...self, ...others], details: COMPLETE };
  };

  const unseenActivity = (team: StoryTeam | undefined) =>
    team?.messageBoardActivity === undefined || state === "empty"
      ? []
      : [
          {
            id: `feed-${team.id}`,
            teamId: team.id,
            postId: team.messageBoardActivity.postId,
            sortPath: "00000000",
            activitySortPath: team.messageBoardActivity.id,
            subscribers: undefined,
            activity: team.messageBoardActivity,
          },
        ];

  const MISSING = { current: undefined, details: COMPLETE };

  const APP_LOG_STATES: Record<ShellStoryState, AppLogStoryState> = {
    loading: "loading",
    error: "error",
    empty: "quiet",
    populated: "unseen",
  };

  const APP_QUERIES = new Set([
    "appStreams.forCircle",
    "appStreams.unseenConversations",
    "appStreams.conversationByPostId",
    "appStreams.log",
    "appStreams.logEntry",
  ]);

  const appLogView = $derived(
    appLogStoryView({
      state: APP_LOG_STATES[state],
      admin: true,
      movedPosts: new Set([APP_LOG_STORY_MOVED_POST]),
    }),
  );

  const myCirclesView = () => ({
    current:
      state === "loading" ? [] : circles.map((row) => ({ ...storyMember(row.slug), team: row })),
    details: state === "loading" ? UNKNOWN : COMPLETE,
  });

  const membershipView = (team: StoryTeam | undefined) =>
    team === undefined
      ? MISSING
      : {
          current: { ...storyMember(team.slug), team: { ...team, connectPeer: undefined } },
          details: COMPLETE,
        };

  const VIEWS: Readonly<
    Record<string, (team: StoryTeam | undefined, tab: string | undefined) => StoryZeroView>
  > = {
    "circles.myCircles": myCirclesView,
    "circles.thisCircle": thisCircleView,
    "circles.memberPage": memberCountView,
    "circles.meMember": (team) =>
      team === undefined
        ? MISSING
        : {
            current: { ...storyMember(team.slug), ...(peeking ? { joinedAt: null } : {}) },
            details: COMPLETE,
          },
    "circleChat.membership": membershipView,
    "circleChat.conversations": (team, tab) =>
      listView(team === undefined ? [] : conversationRows(team, tab)),
    "circles.unseenActivityByPost": (team) => ({
      current: unseenActivity(team),
      details: COMPLETE,
    }),
    "people.meMember": () => ({
      current: {
        id: STORY_SESSION.memberId,
        role: "admin",
        user: {
          id: STORY_SESSION.userId,
          name: "Bruno St John",
          firstName: "Bruno",
          lastName: "St John",
        },
      },
      details: COMPLETE,
    }),
    "connect.forCircle": () => MISSING,
    "chatImports.latest": () => MISSING,
  };

  const STREAM_QUERIES = new Set([
    "circleChat.stream",
    "circleChat.streamEntry",
    "circleChat.streamCard",
    "circleChat.relatedCard",
    "citations.citedMessage",
  ]);

  setStoryZero((queryName, args) => {
    if (STREAM_QUERIES.has(queryName ?? "")) {
      return streamViewFor({ state, readThrough: null })(queryName, args);
    }

    const view = VIEWS[queryName ?? ""];
    const decoded = Option.getOrUndefined(decodeStoryArgs(args));

    if (APP_QUERIES.has(queryName ?? "")) {
      const team = teamFor(decoded);

      return team !== undefined && appStreams.includes(team.slug)
        ? appLogView(queryName, args)
        : { current: [], details: COMPLETE };
    }

    return view === undefined
      ? { current: [], details: COMPLETE }
      : view(teamFor(decoded), decoded?.tab);
  });
</script>

<QueryClientProvider client={queryClient}> {@render children()} </QueryClientProvider>
