<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ArchiveDaySeparator from "./ArchiveDaySeparator.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Slack archive/Day separator",
    component: ArchiveDaySeparator,
    args: { createdAt: new Date(2026, 2, 4, 9).getTime() },
  });
</script>

<Story name="Older day" />

<Story name="Today" args={{ createdAt: Date.now() }} />
