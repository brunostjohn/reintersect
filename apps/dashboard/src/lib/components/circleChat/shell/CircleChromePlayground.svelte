<script lang="ts">
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import type { ShellStoryState } from "./shellStoryFixtures";
  import type { CircleChatView } from "./types";
  import PanelLeft from "@lucide/svelte/icons/panel-left";
  import { m } from "@reintersect/copy/messages";
  import { IsTabletOrBelow, Sidebar } from "@reintersect/ui";
  import AppLog from "$lib/components/circleChat/apps/AppLog.svelte";
  import PrimitiveStoryFrame from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import ActivityViewport from "$lib/components/ui/sidebar/ActivityViewport.svelte";
  import SidebarSection from "$lib/components/ui/sidebar/SidebarSection.svelte";
  import TeamsCollapsible from "$lib/components/ui/sidebar/teams/TeamsCollapsible.svelte";
  import { setAppShellContext } from "$lib/stores/appShell.svelte";
  import CircleChatViewSlot from "./CircleChatViewSlot.svelte";
  import CircleShell from "./CircleShell.svelte";
  import CircleViewPlaceholder from "./CircleViewPlaceholder.svelte";
  import ShellStoryProvider from "./ShellStoryProvider.svelte";
  import { STORY_CIRCLE_SLUG, storyMember, storyTeam } from "./shellStoryFixtures";

  interface Props {
    theme?: StoryTheme;
    state?: ShellStoryState;
    view?: CircleChatView;
    peeking?: boolean;
  }

  const { theme, state = "populated", view = "chat", peeking = false }: Props = $props();

  const CIRCLES = [
    { team: storyTeam({ slug: STORY_CIRCLE_SLUG, name: "Product", emoji: "🌱" }), unread: 3 },
    { team: storyTeam({ slug: "design", name: "Design", emoji: "🎨", ambient: true }), unread: 0 },
    { team: storyTeam({ slug: "engineering", name: "Engineering", emoji: "🔧" }), unread: 0 },
    { team: storyTeam({ slug: "launch", name: "Launch week", emoji: "🚀" }), unread: 0 },
    {
      team: storyTeam({ slug: "general", name: "General", emoji: "💬", kind: "posts" }),
      unread: 1,
    },
  ];
  const NEEDS_ME = { product: 2, engineering: 12 };
  const THIS_WEEK = { product: 7 };
  const EXPANDED = { "team-engineering": true, "team-launch": false };
  const APP_STREAM_CIRCLES = [STORY_CIRCLE_SLUG];

  const appShell = setAppShellContext();
  const isTabletOrBelow = new IsTabletOrBelow();
  const populated = $derived(state === "populated");
</script>

<PrimitiveStoryFrame {theme} width="main">
  <ShellStoryProvider
    {state}
    circles={CIRCLES.map(({ team }) => team)}
    needsMe={NEEDS_ME}
    thisWeek={THIS_WEEK}
    expanded={EXPANDED}
    appStreams={APP_STREAM_CIRCLES}
    {peeking}
  >
    <Sidebar.Provider
      style="--sidebar-width: 18rem;"
      class="h-[44rem] min-h-0 overflow-hidden rounded-xl border border-border/70 bg-background max-md:h-[40rem] max-md:rounded-none max-md:border-x-0"
    >
      {#if !isTabletOrBelow.current}
        <aside class="flex w-72 shrink-0 flex-col border-r border-border/70 py-2">
          <ActivityViewport>
            <SidebarSection sectionKey="circles" label={m.common_labels_circles()}>
              <Sidebar.Menu>
                {#each CIRCLES as { team, unread } (team.id)}
                  {@const member = storyMember(team.slug)}
                  <TeamsCollapsible
                    isOwner={false}
                    {team}
                    lastSeenActivityId={member.lastSeenActivityId}
                    chatReadEntryId={member.chatReadEntryId}
                    notificationMode={member.notificationMode}
                    notificationsMutedAt={member.notificationsMutedAt}
                    notificationsMutedUntil={member.notificationsMutedUntil}
                    notificationCount={populated ? unread : 0}
                  />
                {/each}
              </Sidebar.Menu>
            </SidebarSection>
          </ActivityViewport>
        </aside>
      {/if}

      <div class="flex min-w-0 flex-1 flex-col">
        {#if isTabletOrBelow.current && appShell.mobileTopbar}
          <div class="flex h-14 shrink-0 items-center border-b px-3">
            <span class="flex size-10 shrink-0 items-center justify-center" aria-hidden="true">
              <PanelLeft class="size-5" />
            </span>
            <div class="flex min-w-0 flex-1 items-center gap-1 pl-1">
              {@render appShell.mobileTopbar()}
            </div>
          </div>
        {/if}

        <main bind:this={appShell.mainContent} class="relative min-h-0 flex-1 overflow-hidden">
          <CircleShell slug={STORY_CIRCLE_SLUG} {view}>
            {#if view === "chat"}
              <CircleChatViewSlot />
            {:else if view === "apps"}
              <AppLog teamSlug={STORY_CIRCLE_SLUG} />
            {:else}
              <CircleViewPlaceholder {view} />
            {/if}
          </CircleShell>
        </main>
      </div>
    </Sidebar.Provider>
  </ShellStoryProvider>
</PrimitiveStoryFrame>
