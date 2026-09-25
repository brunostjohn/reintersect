<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import NotificationItemPlayground from "$lib/components/notifications/NotificationItemPlayground.svelte";
  import ShortcodeText from "./ShortcodeText.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/UI/Shortcode text",
    component: ShortcodeText,
    parameters: { layout: "fullscreen" },
  });

  const FRAME = "mx-auto w-full max-w-[560px] px-4 py-10 text-sm sm:px-10";
</script>

<Story name="Known shortcodes">
  <NotificationItemPlayground>
    <p class={FRAME}>
      <ShortcodeText
        text="Shipped :shipit: and celebrated :party-parrot: after review :pixel-perfect:"
      />
    </p>
  </NotificationItemPlayground>
</Story>

<Story name="Unknown shortcode">
  <NotificationItemPlayground>
    <p class={FRAME}><ShortcodeText text="Nothing called :no-such-emoji: exists here" /></p>
  </NotificationItemPlayground>
</Story>

<Story name="Without a custom emoji adapter">
  <p class={FRAME}><ShortcodeText text="Every shortcode stays as text :shipit:" /></p>
</Story>

<Story name="Empty text">
  <NotificationItemPlayground>
    <p class={FRAME}><ShortcodeText text="" /></p>
  </NotificationItemPlayground>
</Story>
