<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ReviewTabPlayground from "./ReviewTabPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Panel/Review tab",
    component: ReviewTabPlayground,
    parameters: { layout: "fullscreen" },
  });
</script>

<Story name="Populated" />
<Story name="With a queued comment" args={{ commentCount: 1 }} />
<Story name="Multiple comments on one line" args={{ commentCount: 3 }} />
<Story name="Phone width" args={{ width: 390, commentCount: 3 }} />
<Story name="Read-only" args={{ canWrite: false }} />
<Story name="Loading" args={{ scenario: "loading" }} />
<Story name="Error" args={{ scenario: "error" }} />
<Story name="Empty" args={{ scenario: "empty" }} />
<Story name="Truncated" args={{ scenario: "truncated" }} />
<Story name="Two thousand files" args={{ scenario: "large" }} />
<Story name="Files that can't be shown" args={{ scenario: "patchProblems" }} />
<Story name="Sandbox asleep" args={{ scenario: "asleep" }} />
<Story name="Sandbox asleep, changes kept" args={{ scenario: "asleepStored", commentCount: 1 }} />
<Story name="Sandbox expired" args={{ scenario: "expired" }} />
<Story name="No repository" args={{ scenario: "noRepository" }} />
