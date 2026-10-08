<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ProfileSettingsPlayground from "$lib/components/ui/settings/parts/user/ProfileSettingsPlayground.svelte";
  import Profile from "./Profile.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Profile",
    component: Profile,
    parameters: { layout: "fullscreen" },
  });
</script>

<Story name="Populated" asChild>
  <ProfileSettingsPlayground state="populated"><Profile /></ProfileSettingsPlayground>
</Story>

<Story name="Loading" asChild>
  <ProfileSettingsPlayground state="loading"><Profile /></ProfileSettingsPlayground>
</Story>

<Story name="Error" asChild>
  <ProfileSettingsPlayground state="error"><Profile /></ProfileSettingsPlayground>
</Story>

<Story name="Empty" asChild>
  <ProfileSettingsPlayground state="empty"><Profile /></ProfileSettingsPlayground>
</Story>
