<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ReadScopeList from "./ReadScopeList.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Slack import/Read scope list",
    component: ReadScopeList,
  });
</script>

<Story asChild name="Default">
  <div class="w-[560px]"><ReadScopeList /></div>
</Story>

<Story asChild name="Phone width">
  <div class="w-[343px]"><ReadScopeList /></div>
</Story>
