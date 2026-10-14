<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import SettingsListToolbarPlayground from "./SettingsListToolbarPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/List toolbar",
    parameters: { layout: "fullscreen" },
  });

  const phone = { viewport: { value: "mobile1", isRotated: false } };
  const light = { darkMode: { current: "light" } };
</script>

<Story name="Members">
  <SettingsListToolbarPlayground variant="members" />
</Story>

<Story name="Members, light" parameters={light}>
  <SettingsListToolbarPlayground variant="members" />
</Story>

<Story name="Capped counts">
  <SettingsListToolbarPlayground variant="members" capped />
</Story>

<Story name="Active filter">
  <SettingsListToolbarPlayground variant="members" initialFilter="admins" />
</Story>

<Story name="Two filter groups">
  <SettingsListToolbarPlayground variant="apiKeys" initialFilter="active" />
</Story>

<Story name="Narrow container">
  <SettingsListToolbarPlayground variant="members" width="max-w-[22rem]" />
</Story>

<Story name="Phone" globals={phone}>
  <SettingsListToolbarPlayground variant="apiKeys" initialFilter="revoked" />
</Story>
