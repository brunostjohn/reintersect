<script lang="ts">
  import type { VideoPlayerStoryFixture } from "./VideoAssetPlayerStoryHarness.svelte";
  import { QueryClient, setQueryClientContext } from "@tanstack/svelte-query";
  import { Editor } from "@tiptap/core";
  import { StarterKit } from "@tiptap/starter-kit";
  import { getAllContexts, onDestroy } from "svelte";
  import { setVideoAdapter } from "#svelte/nodes/video/adapter.ts";
  import { provideVideoPlayerRegistry } from "#svelte/nodes/video/playerRegistry.svelte.ts";
  import { Video } from "#svelte/nodes/video/videoNode.ts";
  import { storyVideoSlots } from "./VideoAssetPlayerStoryHarness.svelte";

  interface Props {
    fixture: VideoPlayerStoryFixture;
    selected?: boolean;
  }

  const { fixture, selected = false }: Props = $props();

  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });

  setQueryClientContext(client);

  setVideoAdapter({
    ...storyVideoSlots(() => fixture),
    posterSources: () => [],
    openMoment: () => Promise.resolve("unavailable"),
    onOutcome: () => {},
  });

  provideVideoPlayerRegistry();

  const contexts = new Map(getAllContexts());

  const mountEditor = (element: HTMLDivElement) => {
    const editor = new Editor({
      element,
      editable: true,
      extensions: [StarterKit, Video.configure({ contexts })],
      content: {
        type: "doc",
        content: [
          {
            type: "video",
            attrs: {
              id: "upload-story",
              title: "Onboarding walkthrough.mp4",
              size: 48_000_000,
              type: "video/mp4",
              durationMs: 65_000,
              aspectRatio: "16:9",
            },
          },
          { type: "paragraph" },
        ],
      },
    });

    if (selected) editor.commands.setNodeSelection(0);

    return () => editor.destroy();
  };

  onDestroy(() => client.clear());
</script>

<div class="min-h-[240px] w-full max-w-2xl rounded-xl bg-background p-4 text-foreground">
  <div {@attach mountEditor}></div>
</div>
