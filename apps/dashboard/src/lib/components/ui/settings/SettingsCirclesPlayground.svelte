<script lang="ts">
  import type { OwnConnectPeer } from "@reintersect/connect-svelte/connectIdentity";
  import { Sidebar, setIsPhoneContext } from "@reintersect/ui";
  import { QueryClient, setQueryClientContext } from "@tanstack/svelte-query";
  import { setContext } from "svelte";
  import { COMPLETE, ERRORED, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import {
    STORY_DISCONNECTED_CIRCLE,
    STORY_REINTERSECT_CIRCLE,
    STORY_SLACK_CIRCLE,
  } from "$lib/components/connect/connectStoryFixtures";
  import { passportEligibilityQueryKey } from "$lib/components/passport/data/usePassportEligibility.svelte";
  import SettingsSidebar from "$lib/components/ui/sidebar/SettingsSidebar.svelte";
  import { teamHeadFixture } from "$lib/story/turnStateFixtures";
  import SettingsIndex from "./SettingsIndex.svelte";

  interface Props {
    surface?: "sidebar" | "phone";
    state?: "populated" | "loading" | "error" | "empty";
  }

  interface StoryCircle {
    readonly id: string;
    readonly slug: string;
    readonly name: string;
    readonly emoji: string;
    readonly visibility: "public" | "private";
    readonly external: boolean;
    readonly connectPeer?: OwnConnectPeer;
  }

  const { surface = "sidebar", state = "populated" }: Props = $props();

  const SESSION = { memberId: "member-story", orgId: "organization-story", userId: "user-story" };

  const pausedSlackPeer: OwnConnectPeer = {
    ...STORY_SLACK_CIRCLE.connectPeer,
    status: "paused",
    connection: {
      peers: (STORY_SLACK_CIRCLE.connectPeer.connection?.peers ?? []).map((peer) =>
        peer.kind === "slack" ? { ...peer, id: "peer-hooli-slack", displayName: "Hooli" } : peer,
      ),
    },
  };

  const CIRCLES: ReadonlyArray<StoryCircle> = [
    {
      id: "team-hands",
      slug: "all-hands",
      name: "All Hands",
      emoji: "🧑‍💻",
      visibility: "private",
      external: false,
    },
    {
      id: "team-design",
      slug: "design",
      name: "Design",
      emoji: "🎨",
      visibility: "public",
      external: false,
    },
    { ...STORY_SLACK_CIRCLE, emoji: "🤝", external: true },
    { ...STORY_REINTERSECT_CIRCLE, emoji: "🤝", external: true },
    { ...STORY_DISCONNECTED_CIRCLE, emoji: "🤝", external: true },
    {
      id: "team-hooli",
      slug: "hooli",
      name: "Hooli support",
      emoji: "🛟",
      visibility: "private",
      external: true,
      connectPeer: pausedSlackPeer,
    },
    {
      id: "team-launch",
      slug: "launch",
      name: "Launch partners",
      emoji: "🚀",
      visibility: "public",
      external: true,
    },
    {
      id: "team-globex",
      slug: "globex-pilot",
      name: "Globex pilot",
      emoji: "🧪",
      visibility: "private",
      external: true,
    },
    {
      id: "team-stark",
      slug: "stark",
      name: "Stark Industries",
      emoji: "🦾",
      visibility: "private",
      external: false,
    },
  ];

  const team = (circle: StoryCircle) => ({
    id: circle.id,
    createdAt: 1,
    slug: circle.slug,
    name: circle.name,
    emoji: circle.emoji,
    description: null,
    image: null,
    imageTransformedAt: null,
    visibility: circle.visibility,
    external: circle.external,
    orgId: SESSION.orgId,
    ...teamHeadFixture({ id: circle.id, postCount: 1, eventCount: 1, createdAt: 1 }),
  });

  const circles = $derived(state === "populated" ? CIRCLES : []);
  const memberships = $derived(
    circles.map((circle) => ({
      id: `membership-${circle.id}`,
      teamId: circle.id,
      memberId: SESSION.memberId,
      role: "owner",
      team: team(circle),
    })),
  );
  const connected = $derived(
    circles.flatMap((circle) =>
      circle.connectPeer ? [{ ...team(circle), connectPeer: circle.connectPeer }] : [],
    ),
  );

  const circlesView = () => {
    if (state === "loading") return { current: [], details: UNKNOWN };
    if (state === "error") return { current: [], details: ERRORED };

    return { current: memberships, details: COMPLETE };
  };

  const queryClient = new QueryClient();

  queryClient.setQueryData(passportEligibilityQueryKey(SESSION), { eligible: false });
  setQueryClientContext(queryClient);
  setContext(AUTH_CTX_KEY, SESSION);
  setIsPhoneContext();
  setStoryZero((queryName) => {
    if (queryName === "circles.myCircles") return circlesView();
    if (queryName === "connect.mine") return { current: connected, details: COMPLETE };
    if (queryName === "people.meMember") {
      return { current: { id: SESSION.memberId, role: "owner" }, details: COMPLETE };
    }

    return { current: [], details: COMPLETE };
  });
</script>

{#if surface === "phone"}
  <div class="h-dvh w-full overflow-y-auto bg-background text-foreground">
    <SettingsIndex />
  </div>
{:else}
  <div class="h-[720px] w-64 bg-background text-foreground">
    <Sidebar.Provider class="min-h-0 h-full flex-col">
      <SettingsSidebar />
    </Sidebar.Provider>
  </div>
{/if}
