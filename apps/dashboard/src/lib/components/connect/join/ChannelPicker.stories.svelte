<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ChannelPicker from "./ChannelPicker.svelte";
  import { STORY_CHANNELS, STORY_CONTEXT, STORY_INSTALLATION } from "./joinStoryFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Connect/Join/Channel picker",
    component: ChannelPicker,
    parameters: { layout: "fullscreen" },
  });

  const phoneViewport = { viewport: { value: "mobile1", isRotated: false } };

  const noop = () => {};
</script>

<Story asChild name="Loading">
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <ChannelPicker installation={undefined} channels={undefined} onretry={noop} onchoose={noop} />
  </div>
</Story>

<Story asChild name="Error">
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <ChannelPicker
      installation={undefined}
      channels={undefined}
      loadError={m.connect_join_picker_load_failed()}
      onretry={noop}
      onchoose={noop}
    />
  </div>
</Story>

<Story asChild name="Empty">
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <ChannelPicker
      installation={STORY_INSTALLATION}
      channels={[]}
      context={STORY_CONTEXT}
      onretry={noop}
      onchoose={noop}
    />
  </div>
</Story>

<Story asChild name="Populated">
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <ChannelPicker
      installation={STORY_INSTALLATION}
      channels={STORY_CHANNELS}
      context={STORY_CONTEXT}
      onretry={noop}
      onchoose={noop}
    />
  </div>
</Story>

<Story asChild name="Connecting">
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <ChannelPicker
      installation={STORY_INSTALLATION}
      channels={STORY_CHANNELS}
      context={STORY_CONTEXT}
      choosing
      onretry={noop}
      onchoose={noop}
    />
  </div>
</Story>

<Story asChild name="Channel needs an invite">
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <ChannelPicker
      installation={STORY_INSTALLATION}
      channels={STORY_CHANNELS}
      context={STORY_CONTEXT}
      chooseError={m.connect_join_channel_needs_invite()}
      onretry={noop}
      onchoose={noop}
    />
  </div>
</Story>

<Story asChild name="Phone" globals={phoneViewport}>
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <ChannelPicker
      installation={STORY_INSTALLATION}
      channels={STORY_CHANNELS}
      context={STORY_CONTEXT}
      onretry={noop}
      onchoose={noop}
    />
  </div>
</Story>
