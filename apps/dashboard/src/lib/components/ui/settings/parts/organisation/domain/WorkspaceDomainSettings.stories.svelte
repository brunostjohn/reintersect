<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ProfileSettingsPlayground from "$lib/components/ui/settings/parts/user/ProfileSettingsPlayground.svelte";
  import WorkspaceDomainSettings from "./WorkspaceDomainSettings.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Workspace domain",
    component: WorkspaceDomainSettings,
    parameters: { layout: "padded" },
  });
</script>

<Story name="Loading" asChild>
  <ProfileSettingsPlayground state="loading"><WorkspaceDomainSettings /></ProfileSettingsPlayground>
</Story>

<Story name="Admin without a domain" asChild>
  <ProfileSettingsPlayground state="populated" memberRole="admin"
    ><WorkspaceDomainSettings /></ProfileSettingsPlayground
  >
</Story>

<Story name="Admin with a domain" asChild>
  <ProfileSettingsPlayground state="populated" memberRole="admin" emailDomain="example.com" autoJoin
    ><WorkspaceDomainSettings /></ProfileSettingsPlayground
  >
</Story>

<Story name="Owner without a domain" asChild>
  <ProfileSettingsPlayground state="populated" memberRole="owner"
    ><WorkspaceDomainSettings /></ProfileSettingsPlayground
  >
</Story>

<Story name="Owner with a domain" asChild>
  <ProfileSettingsPlayground state="populated" memberRole="owner" emailDomain="example.com"
    ><WorkspaceDomainSettings /></ProfileSettingsPlayground
  >
</Story>

<Story name="Member" asChild>
  <ProfileSettingsPlayground state="populated"
    ><WorkspaceDomainSettings /></ProfileSettingsPlayground
  >
</Story>
