<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import DiscordScopeList from "./DiscordScopeList.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Discord import/What it does",
    component: DiscordScopeList,
  });
</script>

<Story asChild name="Default">
  <div class="w-[560px]">
    <DiscordScopeList />
  </div>
</Story>

<Story asChild name="Phone width">
  <div class="w-[343px]">
    <DiscordScopeList />
  </div>
</Story>
