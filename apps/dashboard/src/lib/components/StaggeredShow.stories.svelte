<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import StaggeredShow from "./StaggeredShow.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Staggered show",
    component: StaggeredShow,
  });
</script>

{#snippet content()}
  <span>Content</span>
{/snippet}

<Story name="Delayed" args={{ children: content }} />
<Story name="Immediate" args={{ children: content, delay: 0 }} />
