<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ProfileSettingsPlayground from "$lib/components/ui/settings/parts/user/ProfileSettingsPlayground.svelte";
  import Workspace from "./Workspace.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Workspace",
    component: Workspace,
    parameters: { layout: "fullscreen" },
  });
</script>

<Story name="Populated" asChild>
  <ProfileSettingsPlayground state="populated"><Workspace /></ProfileSettingsPlayground>
</Story>

<Story name="Loading" asChild>
  <ProfileSettingsPlayground state="loading"><Workspace /></ProfileSettingsPlayground>
</Story>

<Story name="Error" asChild>
  <ProfileSettingsPlayground state="error"><Workspace /></ProfileSettingsPlayground>
</Story>

<Story name="Empty" asChild>
  <ProfileSettingsPlayground state="empty"><Workspace /></ProfileSettingsPlayground>
</Story>

<Story name="Admin without a domain" asChild>
  <ProfileSettingsPlayground state="populated" memberRole="admin"
    ><Workspace /></ProfileSettingsPlayground
  >
</Story>

<Story name="Admin with a domain" asChild>
  <ProfileSettingsPlayground state="populated" memberRole="admin" emailDomain="example.com" autoJoin
    ><Workspace /></ProfileSettingsPlayground
  >
</Story>

<Story name="Owner" asChild>
  <ProfileSettingsPlayground state="populated" memberRole="owner"
    ><Workspace /></ProfileSettingsPlayground
  >
</Story>
