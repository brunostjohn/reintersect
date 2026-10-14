<script lang="ts">
  import type { OwnConnectPeer } from "@reintersect/connect-svelte/connectIdentity";
  import type { CallsStoryQueryState } from "$lib/components/calls/block/storyCalls";
  import type { UpcomingCall, UpcomingCallRow, UpcomingMirror } from "./types";
  import { Match } from "effect";
  import { setContext } from "svelte";
  import { COMPLETE, ERRORED, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import { STORY_VIEWER_MEMBER_ID } from "$lib/components/calls/block/callFixtures";
  import UpcomingCalls from "./UpcomingCalls.svelte";

  interface ConnectedStoryCircle {
    readonly id: string;
    readonly connectPeer: OwnConnectPeer;
  }

  interface Props {
    calls?: readonly (UpcomingCall | UpcomingCallRow)[];
    mirrors?: readonly UpcomingMirror[];
    connected?: readonly ConnectedStoryCircle[];
    state?: CallsStoryQueryState;
    width?: number;
  }

  const {
    calls = [],
    mirrors = [],
    connected = [],
    state = "ready",
    width = 1024,
  }: Props = $props();

  const rows = (list: readonly unknown[]) =>
    Match.value(state).pipe(
      Match.when("loading", () => ({ current: [], details: UNKNOWN })),
      Match.when("error", () => ({ current: [], details: ERRORED })),
      Match.when("ready", () => ({ current: list, details: COMPLETE })),
      Match.exhaustive,
    );

  setContext(AUTH_CTX_KEY, {
    memberId: STORY_VIEWER_MEMBER_ID,
    orgId: "organization-story",
    userId: "user-story",
    featurebaseHash: undefined,
    featurebaseToken: undefined,
    intercomHash: undefined,
    intercomToken: undefined,
    meilisearchToken: undefined,
    usesPublicEmailDomain: false,
    activeSubscription: undefined,
    subscriptions: [],
  });
  setStoryZero((queryName) =>
    Match.value(queryName).pipe(
      Match.when("calls.upcomingForMember", () => rows(calls)),
      Match.when("calls.upcomingMirrorsForMember", () => rows(mirrors)),
      Match.when("connect.mine", () => ({ current: connected, details: COMPLETE })),
      Match.orElse(() => ({ current: undefined, details: COMPLETE })),
    ),
  );
</script>

<div class="flex flex-col gap-6" style:max-width="{width}px">
  <UpcomingCalls />
  <p class="text-xs text-muted-foreground">Notifications start here.</p>
</div>
