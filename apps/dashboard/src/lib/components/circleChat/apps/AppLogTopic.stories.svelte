<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { userEvent } from "storybook/test";
  import AppLogTopicPlayground from "./AppLogTopicPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Circle chat/App log/Topic",
    parameters: { layout: "fullscreen" },
  });

  const hoverTopic = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const topic = canvasElement.querySelector<HTMLElement>(
      "[data-app-log-open], [data-switch-tag]",
    );

    if (topic) await userEvent.hover(topic);
  };
</script>

<Story asChild name="Moved thread, dark" play={hoverTopic}>
  <AppLogTopicPlayground state="moved" theme="dark" />
</Story>

<Story asChild name="Moved thread, light" play={hoverTopic}>
  <AppLogTopicPlayground state="moved" theme="light" />
</Story>

<Story asChild name="Unmoved thread with count, dark" play={hoverTopic}>
  <AppLogTopicPlayground state="unmoved" theme="dark" />
</Story>

<Story asChild name="Unmoved thread with count, light" play={hoverTopic}>
  <AppLogTopicPlayground state="unmoved" theme="light" />
</Story>

<Story asChild name="Focused">
  <AppLogTopicPlayground state="focused" theme="dark" />
</Story>

<Story asChild name="Count loading">
  <AppLogTopicPlayground state="loading" theme="dark" />
</Story>
