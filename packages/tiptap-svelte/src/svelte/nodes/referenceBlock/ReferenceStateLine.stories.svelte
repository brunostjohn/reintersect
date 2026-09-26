<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ReferenceStateLine from "./ReferenceStateLine.svelte";

  const { Story } = defineMeta({
    title: "Tiptap/References/State line",
    component: ReferenceStateLine,
  });

  const NOW = Date.parse("2026-09-25T10:00:00.000Z");
</script>

<Story
  name="Neutral"
  args={{ now: NOW, line: { text: "Open for 3 days", tone: "neutral", live: false, since: null } }}
/>
<Story
  name="Progress"
  args={{ now: NOW, line: { text: "In progress · 4 of 9 done", tone: "progress", live: false, since: null } }}
/>
<Story
  name="Success"
  args={{ now: NOW, line: { text: "Passed in 2 min", tone: "success", live: false, since: null } }}
/>
<Story
  name="Failure"
  args={{ now: NOW, line: { text: "Failed at Unit tests", tone: "failure", live: false, since: null } }}
/>
<Story
  name="Warning"
  args={{ now: NOW, line: { text: "Due tomorrow", tone: "warning", live: false, since: null } }}
/>
<Story
  name="Live under a minute"
  args={{
    now: NOW,
    line: { text: "CI running on dev…", tone: "progress", live: true, since: new Date(NOW - 42_000) },
  }}
/>
<Story
  name="Live over a minute"
  args={{
    now: NOW,
    line: {
      text: "CI running on dev… · 3 of 22 jobs done",
      tone: "progress",
      live: true,
      since: new Date(NOW - 5 * 60_000),
    },
  }}
/>
