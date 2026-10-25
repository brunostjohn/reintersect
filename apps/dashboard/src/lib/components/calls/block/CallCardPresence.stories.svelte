<script module lang="ts">
  // i18n-ignore-file: Storybook fixture data, never rendered by the app

  import type { CallPerson } from "./types";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import CallStoryFrame from "$lib/components/calls/stories/CallStoryFrame.svelte";
  import CallCardPresence from "./CallCardPresence.svelte";

  const person = (id: string, name: string, deviceId: string | null = null): CallPerson => ({
    id,
    memberId: null,
    name,
    image: null,
    imageTransformedAt: null,
    deviceId,
  });

  const device = person("device-bruno", "Bruno St John");
  const remote = person("member-grace", "Grace Hopper");
  const voices = [
    person("voice-0", "Bruno St John", device.id),
    person("voice-1", "Fabia Kerr", device.id),
    person("voice-2", "Voice 3", device.id),
  ];

  const { Story } = defineMeta({
    title: "Dashboard/Calls/Call card presence",
    component: CallCardPresence,
  });
</script>

<Story asChild name="Room device with three voices">
  <CallStoryFrame class="p-6"><CallCardPresence people={[device, ...voices]} /></CallStoryFrame>
</Story>

<Story asChild name="Room device and a remote member">
  <CallStoryFrame class="p-6">
    <CallCardPresence people={[device, ...voices, remote]} />
  </CallStoryFrame>
</Story>

<Story asChild name="One voice stays the person">
  <CallStoryFrame class="p-6">
    <CallCardPresence people={[device, voices[0] ?? device, remote]} />
  </CallStoryFrame>
</Story>

<Story asChild name="Nobody in yet">
  <CallStoryFrame class="p-6"><CallCardPresence people={[]} /></CallStoryFrame>
</Story>
