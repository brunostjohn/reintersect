<script module lang="ts">
  import type { Track } from "livekit-client";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import CallStoryFrame from "$lib/components/calls/stories/CallStoryFrame.svelte";
  import { makeParticipants } from "$lib/components/calls/stories/fixtures";
  import { storyTrack, withCameras } from "$lib/components/calls/stories/storyTrack";
  import StageSpotlight from "./StageSpotlight.svelte";

  interface SceneOptions {
    count: number;
    presenterIndex: number;
    track?: Track;
  }

  const screen = storyTrack({ hue: 250, width: 1440, height: 900 });
  const tallScreen = storyTrack({ hue: 160, width: 900, height: 1600 });
  const blankTrack = {
    sid: "story-blank",
    attach: (element: HTMLMediaElement) => element,
    detach: (element: HTMLMediaElement) => element,
  } as unknown as Track;

  const presenting = ({ count, presenterIndex, track = screen }: SceneOptions) => {
    const participants = withCameras(makeParticipants(count)).map((participant, index) =>
      index === presenterIndex ? { ...participant, screenTrack: track } : participant,
    );

    return {
      participants,
      screenShare: { identity: participants[presenterIndex]?.identity ?? "", track },
    };
  };

  const pair = presenting({ count: 2, presenterIndex: 1 });
  const six = presenting({ count: 6, presenterIndex: 1 });
  const noTrack = presenting({ count: 4, presenterIndex: 1, track: blankTrack });
  const crowded = presenting({ count: 11, presenterIndex: 3 });
  const self = presenting({ count: 3, presenterIndex: 0 });
  const tall = presenting({ count: 4, presenterIndex: 2, track: tallScreen });
  const onPin = () => undefined;

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const { Story } = defineMeta({
    title: "Dashboard/Calls/Stage spotlight",
    component: StageSpotlight,
    parameters: { layout: "fullscreen" },
  });
</script>

{#snippet spotlight(scene: typeof pair, pinnedIdentity: string | null = null)}
  <CallStoryFrame class="h-dvh w-full p-3">
    <StageSpotlight {...scene} {pinnedIdentity} localIdentity="member:self" {onPin} />
  </CallStoryFrame>
{/snippet}

<Story asChild name="Someone presenting">{@render spotlight(six)}</Story>

<Story asChild name="Two people">{@render spotlight(pair)}</Story>

<Story asChild name="Waiting for the first frame">{@render spotlight(noTrack)}</Story>

<Story asChild name="Crowded filmstrip">{@render spotlight(crowded, "member:story-8")}</Story>

<Story asChild name="You're presenting">{@render spotlight(self)}</Story>

<Story asChild name="A tall screen">{@render spotlight(tall)}</Story>

<Story asChild name="Phone" globals={PHONE}>{@render spotlight(six)}</Story>

<Story asChild name="Phone, two people" globals={PHONE}>{@render spotlight(pair)}</Story>

<Story asChild name="Phone, crowded filmstrip" globals={PHONE}>
  {@render spotlight(crowded, "member:story-8")}
</Story>
