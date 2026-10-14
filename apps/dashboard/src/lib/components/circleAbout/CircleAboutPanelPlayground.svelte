<script lang="ts">
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import type {
    CircleAboutStoryBanner,
    CircleAboutStoryRole,
    CircleAboutStoryState,
  } from "./circleAboutStoryFixtures";
  import type { CircleAboutPlacement } from "./types";
  import { Drawer } from "@reintersect/ui";
  import PrimitiveStoryFrame from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import CircleAboutPanel from "./CircleAboutPanel.svelte";
  import CircleAboutStoryProvider from "./CircleAboutStoryProvider.svelte";
  import { STORY_ABOUT_SLUG, storyAboutConnection } from "./circleAboutStoryFixtures";

  interface Props {
    theme?: StoryTheme;
    state?: CircleAboutStoryState;
    role?: CircleAboutStoryRole;
    visibility?: "public" | "private";
    banner?: CircleAboutStoryBanner;
    longDescription?: boolean;
    crowd?: boolean;
    connected?: boolean;
    placement?: CircleAboutPlacement;
  }

  const {
    theme,
    state = "populated",
    role = "admin",
    visibility = "private",
    banner = "ok",
    longDescription = false,
    crowd = false,
    connected = false,
    placement = "side",
  }: Props = $props();

  const connection = $derived(connected ? storyAboutConnection() : undefined);
</script>

<PrimitiveStoryFrame {theme} width="column">
  <CircleAboutStoryProvider {state} {role} {visibility} {banner} {longDescription} {crowd}>
    {#if placement === "drawer"}
      <Drawer.Root open fixed shouldScaleBackground={false}>
        <Drawer.Content
          hideHandle
          class="mt-0 h-full max-h-full rounded-none border-0 bg-background"
        >
          <CircleAboutPanel
            slug={STORY_ABOUT_SLUG}
            placement="drawer"
            {connection}
            onclose={() => undefined}
          />
        </Drawer.Content>
      </Drawer.Root>
    {:else}
      <div
        class="h-[760px] w-[400px] max-w-full overflow-hidden rounded-xl border border-border/70"
        data-circle-about-story={state}
      >
        <CircleAboutPanel
          slug={STORY_ABOUT_SLUG}
          placement="side"
          {connection}
          onclose={() => undefined}
        />
      </div>
    {/if}
  </CircleAboutStoryProvider>
</PrimitiveStoryFrame>
