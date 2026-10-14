<script module lang="ts">
  import type { DmContextToggleState } from "./types";

  const CLOSED_PANEL: DmContextToggleState = { open: false, toggle: () => undefined };
</script>

<script lang="ts">
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import type { DmContextStoryWaiting } from "./dmContextStoryFixtures";
  import { IsTabletOrBelow } from "@reintersect/ui";
  import PanelToggleButton from "$lib/components/agents/panel/PanelToggleButton.svelte";
  import ChatStoryProvider from "$lib/components/circleChat/chat/ChatStoryProvider.svelte";
  import DmTopbar from "$lib/components/dms/DmTopbar.svelte";
  import { DM_STORY_PARTNER, DM_STORY_VIEWER } from "$lib/components/dms/dmStoryFixtures";
  import { setPresenceContext } from "$lib/presence";
  import { dmContextViewFor } from "./dmContextStoryFixtures";

  interface Props {
    waitingOn?: DmContextStoryWaiting;
    subtitle?: string | null;
    theme?: StoryTheme;
  }

  const { waitingOn = "viewer", subtitle = null, theme }: Props = $props();

  setPresenceContext({ isOnline: () => true, presenceOf: () => "online" });

  const isTabletOrBelow = new IsTabletOrBelow();

  const context = $derived(dmContextViewFor({ state: "populated", waitingOn }));

  const viewFor = (queryName: string | undefined, args: unknown) => {
    const view = context(queryName, args);

    return queryName === "people.person"
      ? { ...view, current: { ...DM_STORY_PARTNER, subtitle } }
      : view;
  };
</script>

<ChatStoryProvider {viewFor} memberId={DM_STORY_VIEWER.id} {theme} width="column">
  <div
    class="relative overflow-hidden rounded-lg border border-border/70 bg-background [&>header]:border-b-0"
    data-dm-waiting-story={waitingOn}
  >
    {#if isTabletOrBelow.current}
      <div class="flex h-12 items-center px-2">
        <DmTopbar partnerId={DM_STORY_PARTNER.id} placement="phone" context={CLOSED_PANEL} />
      </div>
    {:else}
      <DmTopbar partnerId={DM_STORY_PARTNER.id} placement="page" context={CLOSED_PANEL} />
      <div
        data-desktop-titlebar-controls
        class="absolute right-3 top-0 z-30 flex h-12 items-center"
      >
        <PanelToggleButton panel={CLOSED_PANEL} />
      </div>
    {/if}
  </div>
</ChatStoryProvider>
