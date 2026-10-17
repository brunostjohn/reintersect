<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { userEvent } from "storybook/test";
  import AppLogTopicTagPlayground from "./AppLogTopicTagPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Circle chat/App log/Topic tag",
    parameters: { layout: "fullscreen" },
  });

  const hoverTag = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const tag = canvasElement.querySelector<HTMLElement>("[data-switch-tag]");

    if (tag) await userEvent.hover(tag);
  };
</script>

<Story asChild name="Count loaded, dark" play={hoverTag}>
  <AppLogTopicTagPlayground state="loaded" theme="dark" />
</Story>

<Story asChild name="Count loaded, light" play={hoverTag}>
  <AppLogTopicTagPlayground state="loaded" theme="light" />
</Story>

<Story asChild name="Count loading">
  <AppLogTopicTagPlayground state="loading" theme="dark" />
</Story>

<Story asChild name="Thread not found">
  <AppLogTopicTagPlayground state="missing" theme="dark" />
</Story>

<Story asChild name="Count failed">
  <AppLogTopicTagPlayground state="failed" theme="dark" />
</Story>
