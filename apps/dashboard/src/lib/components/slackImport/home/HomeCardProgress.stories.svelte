<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import HomeCardProgress from "./HomeCardProgress.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Slack import/Home card progress",
    component: HomeCardProgress,
  });

  const THREE_HOURS = 3 * 60 * 60 * 1000;
</script>

<Story asChild name="Reading the export">
  <div class="w-[560px]">
    <HomeCardProgress view={{ kind: "parsing", parts: 2 }} />
  </div>
</Story>

<Story asChild name="Starting messages">
  <div class="w-[560px]">
    <HomeCardProgress view={{ kind: "importing", messages: 0, threads: 0 }} />
  </div>
</Story>

<Story asChild name="Importing">
  <div class="w-[560px]">
    <HomeCardProgress view={{ kind: "importing", messages: 1204, threads: 88 }} />
  </div>
</Story>

<Story asChild name="Promoting">
  <div class="w-[560px]">
    <HomeCardProgress view={{ kind: "promoting", messages: 1204, threads: 88 }} />
  </div>
</Story>

<Story asChild name="Files">
  <div class="w-[343px]">
    <HomeCardProgress
      view={{
        kind: "downloadingFiles",
        downloaded: 412,
        total: 1830,
        estimatedEndAt: Date.now() + THREE_HOURS,
      }}
    />
  </div>
</Story>

<Story asChild name="Remembering">
  <div class="w-[560px]">
    <HomeCardProgress view={{ kind: "remembering", done: 42, planned: 180 }} />
  </div>
</Story>

<Story asChild name="Remembering, planning">
  <div class="w-[343px]">
    <HomeCardProgress view={{ kind: "remembering", done: 0, planned: 0 }} />
  </div>
</Story>
