<script lang="ts">
  import type { OwnConnectPeer } from "@reintersect/connect-svelte/connectIdentity";
  import type { ConnectPeerStatus } from "@reintersect/effect/schema";
  import { deterministicUlid } from "@reintersect/database/ulid";
  import { Sidebar, setIsPhoneContext } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { Predicate } from "effect";
  import { setContext } from "svelte";
  import { COMPLETE, ERRORED, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import {
    STORY_CONNECTED_CIRCLES,
    STORY_LONG_NAMES_CIRCLE,
  } from "$lib/components/connect/connectStoryFixtures";
  import ActivityViewport from "$lib/components/ui/sidebar/ActivityViewport.svelte";
  import { provideSidebarRankingPaused } from "$lib/components/ui/sidebar/sidebarRanking.svelte";
  import { useSidebarSections } from "$lib/preferences";
  import { provideCircleActivityVisit } from "$lib/stores/circleActivityVisit.svelte";
  import { provideCircleFeedPageSize } from "$lib/stores/circleFeedPageSize";
  import { readStateFixture, teamHeadFixture } from "$lib/story/turnStateFixtures";
  import ExternalCollapsible from "./ExternalCollapsible.svelte";

  interface Props {
    state?:
      | "populated"
      | "exactly-seven"
      | "mixed"
      | "discord"
      | "long-names"
      | "hidden-news"
      | "loading"
      | "error"
      | "empty";
    admin?: boolean;
    paused?: boolean;
    pinned?: ReadonlyArray<string>;
  }

  interface StoryPeer {
    readonly id: string;
    readonly kind: "reintersect" | "slack" | "discord";
    readonly role: "host" | "peer";
    readonly displayName: string;
    readonly status: ConnectPeerStatus;
    readonly statusReason?: string | null;
    readonly joinedAt: number | null;
  }

  interface StoryExternalCircle {
    readonly id: string;
    readonly slug: string;
    readonly name: string;
    readonly emoji: string;
    readonly visibility: "public" | "private";
    readonly connectPeer?: OwnConnectPeer;
    readonly detachedPeer?: StoryPeer & { readonly connection: { peers: StoryPeer[] } };
  }

  const { state = "populated", admin = false, pinned = [], paused = false }: Props = $props();

  const SESSION = { memberId: "member-story", orgId: "organization-story", userId: "user-story" };
  const JOINED_AT = Date.UTC(2026, 7, 3);

  const storyPeer = ({ statusReason = null, ...peer }: StoryPeer) => ({
    ...peer,
    connectionId: `connection-${peer.id}`,
    statusReason,
    avatarUrl: null,
    organizationId: null,
    disconnectedAt: peer.status === "disconnected" ? JOINED_AT : null,
    createdAt: JOINED_AT,
    updatedAt: JOINED_AT,
  });

  const hostPeer = (id: string, status: ConnectPeerStatus = "active") =>
    storyPeer({
      id,
      kind: "reintersect",
      role: "host",
      displayName: "Reintersect",
      status,
      joinedAt: null,
    });

  const hooliHost = hostPeer("peer-hooli-host", "paused");
  const hooliSlack = storyPeer({
    id: "peer-hooli-slack",
    kind: "slack",
    role: "peer",
    displayName: "Hooli",
    status: "active",
    joinedAt: JOINED_AT,
  });
  const initechHost = hostPeer("peer-initech-host", "invited");
  const initechInvite = storyPeer({
    id: "peer-initech-invite",
    kind: "reintersect",
    role: "peer",
    displayName: "Initech",
    status: "invited",
    joinedAt: null,
  });
  const globexHost = hostPeer("peer-globex-host");
  const globexSlack = storyPeer({
    id: "peer-globex-slack",
    kind: "slack",
    role: "peer",
    displayName: "Globex",
    status: "disconnected",
    joinedAt: JOINED_AT,
  });

  const discordPeer = (peer: Omit<StoryPeer, "kind" | "role" | "joinedAt">) =>
    storyPeer({ ...peer, kind: "discord", role: "peer", joinedAt: JOINED_AT });

  const piperHost = hostPeer("peer-piper-host");
  const piperDiscord = discordPeer({
    id: "peer-piper-discord",
    displayName: "Pied Piper",
    status: "paused",
    statusReason: "guild_removed",
  });
  const ravigaHost = storyPeer({
    id: "peer-raviga-host",
    kind: "reintersect",
    role: "host",
    displayName: "Reintersect",
    status: "paused",
    statusReason: "subscription_lapsed",
    joinedAt: null,
  });
  const ravigaDiscord = discordPeer({
    id: "peer-raviga-discord",
    displayName: "Raviga",
    status: "paused",
    statusReason: "host_subscription_lapsed",
  });
  const aviatoHost = hostPeer("peer-aviato-host");
  const aviatoDiscord = discordPeer({
    id: "peer-aviato-discord",
    displayName: "Aviato",
    status: "revoked",
    statusReason: "guild_removed",
  });
  const endframeHost = hostPeer("peer-endframe-host");
  const endframeDiscord = discordPeer({
    id: "peer-endframe-discord",
    displayName: "Endframe Developer Relations, Community and Partnerships Server",
    status: "active",
  });

  const DISCORD_CIRCLES: ReadonlyArray<StoryExternalCircle> = [
    {
      id: "team-piper",
      slug: "pied-piper-community",
      name: "Pied Piper community",
      emoji: "🎹",
      visibility: "public",
      connectPeer: { ...piperHost, connection: { peers: [piperHost, piperDiscord] } },
    },
    {
      id: "team-raviga",
      slug: "raviga-portfolio",
      name: "Raviga portfolio",
      emoji: "💼",
      visibility: "private",
      connectPeer: { ...ravigaHost, connection: { peers: [ravigaHost, ravigaDiscord] } },
    },
    {
      id: "team-aviato",
      slug: "aviato-pilot",
      name: "Aviato pilot",
      emoji: "✈️",
      visibility: "public",
      detachedPeer: { ...aviatoHost, connection: { peers: [aviatoHost, aviatoDiscord] } },
    },
    {
      id: "team-endframe",
      slug: "endframe",
      name: "Endframe launch partners and weekly syncs",
      emoji: "🎞️",
      visibility: "public",
      connectPeer: { ...endframeHost, connection: { peers: [endframeHost, endframeDiscord] } },
    },
  ];

  const DETACHED_CIRCLES: ReadonlyArray<StoryExternalCircle> = [
    {
      id: "team-hooli",
      slug: "hooli-support",
      name: "Hooli support",
      emoji: "🛟",
      visibility: "public",
      connectPeer: { ...hooliHost, connection: { peers: [hooliHost, hooliSlack] } },
    },
    {
      id: "team-launch",
      slug: "launch-partners",
      name: "Launch partners",
      emoji: "🚀",
      visibility: "private",
    },
    {
      id: "team-initech",
      slug: "initech-audit",
      name: "Initech audit",
      emoji: "🧾",
      visibility: "public",
      detachedPeer: { ...initechHost, connection: { peers: [initechHost, initechInvite] } },
    },
    {
      id: "team-globex",
      slug: "globex-pilot",
      name: "Globex pilot",
      emoji: "🧪",
      visibility: "public",
      detachedPeer: { ...globexHost, connection: { peers: [globexHost, globexSlack] } },
    },
  ];

  const circles = $derived.by((): ReadonlyArray<StoryExternalCircle> => {
    const linked = STORY_CONNECTED_CIRCLES.map((circle) => ({ ...circle, emoji: "🤝" }));

    if (state === "empty") return [];
    if (state === "long-names") return [{ ...STORY_LONG_NAMES_CIRCLE, emoji: "🤝" }];
    if (state === "exactly-seven") return [...linked, ...DETACHED_CIRCLES.slice(0, 3)];
    if (state === "mixed" || state === "hidden-news") {
      return [...linked, ...DETACHED_CIRCLES, ...DISCORD_CIRCLES];
    }
    if (state === "discord") return DISCORD_CIRCLES;

    return linked;
  });

  const HOUR = 60 * 60 * 1000;

  const team = (circle: StoryExternalCircle, index: number) => ({
    id: circle.id,
    createdAt: 1,
    slug: circle.slug,
    name: circle.name,
    emoji: circle.emoji,
    description: null,
    image: null,
    imageTransformedAt: null,
    visibility: circle.visibility,
    external: true,
    orgId: SESSION.orgId,
    ...teamHeadFixture({
      id: circle.id,
      latestActivityId: deterministicUlid(JOINED_AT - index * HOUR, circle.id),
      latestStreamEntryId: deterministicUlid(JOINED_AT - index * HOUR, circle.id),
      postCount: 1,
      eventCount: 1,
      createdAt: 1,
    }),
    messageBoardActivity: undefined,
  });

  const memberships = $derived(
    circles.map((circle, index) => ({
      id: `membership-${circle.id}`,
      teamId: circle.id,
      memberId: SESSION.memberId,
      role: "member",
      createdAt: JOINED_AT,
      joinedAt: JOINED_AT,
      lastVisitedAt: null,
      pinPosition: pinned.includes(circle.id) ? `a${pinned.indexOf(circle.id)}` : null,
      notificationMode: "all",
      notificationsMutedAt: null,
      notificationsMutedUntil: null,
      ...readStateFixture({
        id: `membership-${circle.id}`,
        chatReadEntryId: state === "hidden-news" && index > 2 ? "0" : null,
      }),
      team: team(circle, index),
    })),
  );

  const connected = $derived(
    circles.flatMap((circle, index) =>
      circle.connectPeer ? [{ ...team(circle, index), connectPeer: circle.connectPeer }] : [],
    ),
  );

  const connectionsView = () => {
    if (state === "loading") return { current: undefined, details: UNKNOWN };
    if (state === "error") return { current: undefined, details: ERRORED };

    return { current: connected, details: COMPLETE };
  };

  const detachedView = (args: unknown) => {
    if (state === "error") return { current: undefined, details: ERRORED };

    const circle = circles.find(
      ({ id }) => Predicate.hasProperty(args, "teamId") && args.teamId === id,
    );

    return { current: circle?.connectPeer ?? circle?.detachedPeer, details: COMPLETE };
  };

  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });

  provideSidebarRankingPaused(() => paused);
  setContext(AUTH_CTX_KEY, SESSION);
  setIsPhoneContext();
  provideCircleFeedPageSize();
  provideCircleActivityVisit();
  useSidebarSections().bindUser(SESSION.userId);
  setStoryZero((queryName, args) => {
    if (queryName === "connect.mine") return connectionsView();
    if (queryName === "connect.forCircle") return detachedView(args);
    if (queryName === "circles.myCircles") return { current: memberships, details: COMPLETE };
    if (queryName === "people.meMember") {
      return {
        current: { id: SESSION.memberId, role: admin ? "owner" : "member" },
        details: COMPLETE,
      };
    }

    return { current: undefined, details: COMPLETE };
  });
</script>

<QueryClientProvider client={queryClient}>
  <div class="w-72 bg-background p-2 text-foreground">
    <Sidebar.Provider class="min-h-0 max-h-80 flex-col">
      <ActivityViewport>
        <ExternalCollapsible />
      </ActivityViewport>
    </Sidebar.Provider>
  </div>
</QueryClientProvider>
