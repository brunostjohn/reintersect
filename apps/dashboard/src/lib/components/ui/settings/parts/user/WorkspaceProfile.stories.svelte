<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ProfileSettingsPlayground from "$lib/components/ui/settings/parts/user/ProfileSettingsPlayground.svelte";
  import WorkspaceProfile from "./WorkspaceProfile.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/WorkspaceProfile",
    component: WorkspaceProfile,
    parameters: { layout: "fullscreen" },
  });
</script>

<Story name="Populated" asChild>
  <ProfileSettingsPlayground state="populated"><WorkspaceProfile /></ProfileSettingsPlayground>
</Story>

<Story name="Loading" asChild>
  <ProfileSettingsPlayground state="loading"><WorkspaceProfile /></ProfileSettingsPlayground>
</Story>

<Story name="Error" asChild>
  <ProfileSettingsPlayground state="error"><WorkspaceProfile /></ProfileSettingsPlayground>
</Story>

<Story name="Empty" asChild>
  <ProfileSettingsPlayground state="empty"><WorkspaceProfile /></ProfileSettingsPlayground>
</Story>
