<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ChannelPickerDone from "./ChannelPickerDone.svelte";
  import { STORY_CHOSEN } from "./joinStoryFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Connect/Join/Channel connected",
    component: ChannelPickerDone,
    parameters: { layout: "fullscreen" },
  });

  const phoneViewport = { viewport: { value: "mobile1", isRotated: false } };
</script>

<Story asChild name="Populated">
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <ChannelPickerDone chosen={STORY_CHOSEN} />
  </div>
</Story>

<Story asChild name="Long channel name">
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <ChannelPickerDone
      chosen={{ ...STORY_CHOSEN, channelName: "eng-sync-and-incident-follow-ups-with-rocicorp" }}
    />
  </div>
</Story>

<Story asChild name="Phone" globals={phoneViewport}>
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <ChannelPickerDone chosen={STORY_CHOSEN} />
  </div>
</Story>
