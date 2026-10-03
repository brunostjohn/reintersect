<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import StatusLine from "./StatusLine.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Slack import/Status line",
    component: StatusLine,
  });
</script>

<Story asChild name="Every status">
  <ul class="flex w-[343px] flex-col gap-1 text-[13px] leading-5">
    <StatusLine status="done">14 channels</StatusLine>
    <StatusLine status="pending">Reading people…</StatusLine>
    <StatusLine status="todo">Group channels into circles</StatusLine>
    <StatusLine status="skipped">No announcement</StatusLine>
  </ul>
</Story>

<Story asChild name="Wrapping text">
  <ul class="flex w-[180px] flex-col gap-1 text-[13px] leading-5">
    <StatusLine status="pending">Grouping 1,204 channels into circles…</StatusLine>
  </ul>
</Story>
