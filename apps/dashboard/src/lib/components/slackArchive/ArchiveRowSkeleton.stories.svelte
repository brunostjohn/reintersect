<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ArchiveRowSkeleton from "./ArchiveRowSkeleton.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Slack archive/Row skeleton",
    component: ArchiveRowSkeleton,
  });
</script>

<Story name="Loading" />
