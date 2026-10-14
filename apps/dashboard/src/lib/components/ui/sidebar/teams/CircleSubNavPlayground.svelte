<script lang="ts">
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import type { ShellStoryState } from "$lib/components/circleChat/shell/shellStoryFixtures";
  import { m } from "@reintersect/copy/messages";
  import { Sidebar } from "@reintersect/ui";
  import PrimitiveStoryFrame from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import ShellStoryProvider from "$lib/components/circleChat/shell/ShellStoryProvider.svelte";
  import {
    STORY_CIRCLE_SLUG,
    storyMember,
    storyTeam,
  } from "$lib/components/circleChat/shell/shellStoryFixtures";
  import ActivityViewport from "$lib/components/ui/sidebar/ActivityViewport.svelte";
  import SidebarSection from "$lib/components/ui/sidebar/SidebarSection.svelte";
  import { useCircleNavExpansion } from "$lib/preferences/circleNavExpansion.svelte";
  import TeamsCollapsible from "./TeamsCollapsible.svelte";

  interface Props {
    theme?: StoryTheme;
    state?: ShellStoryState;
    held?: Readonly<Record<string, boolean>>;
  }

  const HELD = { "team-engineering": true, "team-launch": true, "team-random": false };

  const { theme, state = "populated", held = HELD }: Props = $props();

  const CIRCLES = [
    { team: storyTeam({ slug: STORY_CIRCLE_SLUG, name: "Product", emoji: "🌱" }), unread: 3 },
    { team: storyTeam({ slug: "design", name: "Design", emoji: "🎨", ambient: true }), unread: 0 },
    { team: storyTeam({ slug: "engineering", name: "Engineering", emoji: "🔧" }), unread: 0 },
    {
      team: storyTeam({ slug: "launch", name: "Launch week", emoji: "🚀", ambient: true }),
      unread: 0,
    },
    {
      team: storyTeam({ slug: "general", name: "General", emoji: "💬", kind: "posts" }),
      unread: 2,
    },
    { team: storyTeam({ slug: "random", name: "Random", emoji: "🎲" }), unread: 4, muted: true },
  ];
  const NEEDS_ME = { product: 2, engineering: 12, launch: 1 };
  const APP_STREAM_CIRCLES = [STORY_CIRCLE_SLUG, "engineering"];

  useCircleNavExpansion().bindUser("circle-sub-nav-story");

  const populated = $derived(state === "populated" || state === "loading" || state === "error");
</script>

<PrimitiveStoryFrame {theme} width="narrow">
  <ShellStoryProvider
    {state}
    circles={CIRCLES.map(({ team }) => team)}
    needsMe={NEEDS_ME}
    expanded={held}
    appStreams={APP_STREAM_CIRCLES}
  >
    <Sidebar.Provider class="min-h-0 flex-col" style="--sidebar-width: 18rem;">
      <ActivityViewport>
        <SidebarSection sectionKey="circles" label={m.common_labels_circles()}>
          <Sidebar.Menu>
            {#each CIRCLES as { team, unread, muted } (team.id)}
              {@const member = storyMember(team.slug)}
              <TeamsCollapsible
                isOwner={false}
                {team}
                lastSeenActivityId={member.lastSeenActivityId}
                chatReadEntryId={member.chatReadEntryId}
                notificationMode={member.notificationMode}
                notificationsMutedAt={muted ? 1 : null}
                notificationsMutedUntil={null}
                notificationCount={populated ? unread : 0}
              />
            {/each}
          </Sidebar.Menu>
        </SidebarSection>
      </ActivityViewport>
    </Sidebar.Provider>
  </ShellStoryProvider>
</PrimitiveStoryFrame>
