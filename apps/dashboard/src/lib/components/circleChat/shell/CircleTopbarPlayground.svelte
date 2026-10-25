<script lang="ts">
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import type { ShellStoryState } from "./shellStoryFixtures";
  import type {
    CircleCallMenu,
    CircleChatView,
    CircleTopbarMember,
    CircleTopbarPlacement,
  } from "./types";
  import PanelLeft from "@lucide/svelte/icons/panel-left";
  import { connectIdentity } from "@reintersect/connect-svelte/connectIdentity";
  import { m } from "@reintersect/copy/messages";
  import { untrack } from "svelte";
  import { STORY_ABOUT_BOOKMARKS } from "$lib/components/circleAbout/circleAboutStoryFixtures";
  import PrimitiveStoryFrame from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import { STORY_SLACK_CIRCLE } from "$lib/components/connect/connectStoryFixtures";
  import CircleTopbar from "./CircleTopbar.svelte";
  import ShellStoryProvider from "./ShellStoryProvider.svelte";
  import {
    STORY_CIRCLE_SLUG,
    STORY_TOPBAR_MEMBERS,
    storyMember,
    storyTeam,
  } from "./shellStoryFixtures";

  interface Props {
    theme?: StoryTheme;
    state?: ShellStoryState;
    view?: CircleChatView;
    placement?: CircleTopbarPlacement;
    narrow?: boolean;
    thingsThisWeek?: number;
    waitingOnYou?: string;
    callPending?: boolean;
    callLive?: boolean;
    aboutOpen?: boolean;
    bookmarks?: boolean;
    crowd?: boolean;
    externalMembers?: boolean;
    connected?: boolean;
  }

  const {
    theme,
    state: storyState = "populated",
    view = "chat",
    placement = "page",
    narrow = false,
    thingsThisWeek = 12,
    waitingOnYou = "2",
    callPending = false,
    callLive = false,
    aboutOpen: initialAboutOpen = false,
    bookmarks = true,
    crowd = false,
    externalMembers = false,
    connected = false,
  }: Props = $props();

  const team = $derived({
    ...storyTeam({ slug: STORY_CIRCLE_SLUG, name: "Product", emoji: "🌱" }),
    external: connected,
  });
  const connection = connectIdentity(STORY_SLACK_CIRCLE.connectPeer);
  const noop = () => undefined;
  const callMenu = $derived<CircleCallMenu>({
    ready: true,
    pending: callPending,
    live: callLive,
    presentCount: callLive ? 3 : 0,
    label: callLive ? m.calls_action_join_with_present({ count: 3 }) : m.calls_action_start(),
    startNew: callLive ? noop : undefined,
    schedule: noop,
    copyLink: callLive ? noop : undefined,
    upcomingAt: null,
    nowMs: Date.now(),
    request: () => Promise.resolve(),
  });
  const LOAD_STATES = {
    loading: "loading",
    error: "error",
    empty: "ready",
    populated: "ready",
  } as const;

  const CROWD_COUNT = { count: 99, capped: true };

  const populated = $derived(storyState === "populated");
  const memberCount = $derived.by(() => {
    if (crowd) return CROWD_COUNT;

    return {
      count: (populated ? STORY_TOPBAR_MEMBERS.length + 1 : 1) + (externalMembers ? 2 : 0),
      capped: false,
    };
  });
  const members: ReadonlyArray<CircleTopbarMember> = $derived([
    ...(externalMembers
      ? [
          {
            id: "external-avery",
            memberId: "external-avery",
            user: null,
            external: { displayName: "Avery Chen", avatarUrl: null },
          },
        ]
      : []),
    ...(populated ? STORY_TOPBAR_MEMBERS : []),
  ]);

  let aboutOpen = $state(untrack(() => initialAboutOpen));
</script>

{#snippet topbar(placementFor: CircleTopbarPlacement)}
  <CircleTopbar
    placement={placementFor}
    slug={team.slug}
    {view}
    loadState={LOAD_STATES[storyState]}
    circle={team}
    connection={connected ? connection : undefined}
    connectionSettled
    canManage
    isOwner={false}
    member={storyMember(team.slug)}
    summary={populated ? { thingsThisWeek, waitingOnYou } : {}}
    {members}
    {memberCount}
    bookmarks={populated && bookmarks ? STORY_ABOUT_BOOKMARKS : []}
    {aboutOpen}
    call={{ menu: callMenu, pending: callPending, recordRoom: noop }}
    onToggleAbout={() => (aboutOpen = !aboutOpen)}
    onRetry={() => undefined}
  />
{/snippet}

<PrimitiveStoryFrame {theme} width="main">
  <ShellStoryProvider state={storyState} circles={[team]}>
    {#if placement === "phone"}
      <div
        class="w-[375px] max-w-full overflow-hidden rounded-xl border border-border/70 bg-background"
      >
        <div class="flex h-14 items-center border-b px-3">
          <span class="flex size-10 shrink-0 items-center justify-center" aria-hidden="true">
            <PanelLeft class="size-5" />
          </span>
          <div class="flex min-w-0 flex-1 items-center gap-1 pl-1">{@render topbar("phone")}</div>
        </div>
        <div class="h-40"></div>
      </div>
    {:else}
      <div
        class={[
          "overflow-hidden rounded-xl border border-border/70 bg-background",
          narrow ? "w-[520px] max-w-full" : "w-full",
        ]}
      >
        {@render topbar("page")}
        <div class="h-40"></div>
      </div>
    {/if}
  </ShellStoryProvider>
</PrimitiveStoryFrame>
