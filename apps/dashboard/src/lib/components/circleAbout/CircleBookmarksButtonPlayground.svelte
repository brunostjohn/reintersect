<script lang="ts">
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import { cn } from "@reintersect/ui/utils";
  import PrimitiveStoryFrame from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import CircleAboutStoryProvider from "./CircleAboutStoryProvider.svelte";
  import CircleBookmarkQuickList from "./CircleBookmarkQuickList.svelte";
  import CircleBookmarksButton from "./CircleBookmarksButton.svelte";
  import { STORY_ABOUT_BOOKMARKS } from "./circleAboutStoryFixtures";
  import { CIRCLE_CARD_SURFACE_CLASS } from "./circleCard";

  interface Props {
    theme?: StoryTheme;
    state?: "empty" | "populated";
    admin?: boolean;
  }

  const { theme, state = "populated", admin = true }: Props = $props();

  const rows = $derived(state === "empty" ? [] : STORY_ABOUT_BOOKMARKS);
  const teamId = "team-launch";
</script>

<PrimitiveStoryFrame {theme} width="column">
  <CircleAboutStoryProvider
    {state}
    role={admin ? "admin" : "member"}
    visibility="public"
    banner="none"
  >
    <div class="flex flex-col gap-6">
      <div
        class="flex h-12 w-full items-center justify-end gap-1 rounded-xl border border-border/70 bg-background px-3"
        data-circle-bookmarks-story={state}
      >
        <CircleBookmarksButton {teamId} {rows} canManage={admin} />
      </div>

      <div class={cn(CIRCLE_CARD_SURFACE_CLASS, "p-1")} data-circle-bookmarks-story-list="">
        <CircleBookmarkQuickList {teamId} {rows} canManage={admin} onnavigate={() => undefined} />
      </div>
    </div>
  </CircleAboutStoryProvider>
</PrimitiveStoryFrame>
