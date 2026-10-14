<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, within } from "storybook/test";
  import ProfileSettingsPlayground from "$lib/components/ui/settings/parts/user/ProfileSettingsPlayground.svelte";
  import Workspace from "./Workspace.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Workspace",
    component: Workspace,
    parameters: { layout: "fullscreen" },
  });

  const phone = { viewport: { value: "mobile1", isRotated: false } };
  const light = { darkMode: { current: "light" } };

  const renamesWithFailure = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);
    const name = await canvas.findByLabelText(m.settings_workspace_profile_name_label());

    await userEvent.clear(name);
    await userEvent.type(name, "Northwind");
    await expect(
      await canvas.findByText(m.settings_workspace_general_name_save_failed(), undefined, {
        timeout: 3000,
      }),
    ).toBeVisible();
  };
</script>

<Story name="Owner without a domain" asChild>
  <ProfileSettingsPlayground state="populated" memberRole="owner"
    ><Workspace /></ProfileSettingsPlayground
  >
</Story>

<Story name="Owner without a domain, light" asChild parameters={light}>
  <ProfileSettingsPlayground state="populated" memberRole="owner"
    ><Workspace /></ProfileSettingsPlayground
  >
</Story>

<Story name="Owner with a domain, auto join on" asChild>
  <ProfileSettingsPlayground
    state="populated"
    memberRole="owner"
    emailDomain="northwind.studio"
    autoJoin
    ><Workspace /></ProfileSettingsPlayground
  >
</Story>

<Story name="Owner with a domain, auto join off" asChild>
  <ProfileSettingsPlayground state="populated" memberRole="owner" emailDomain="northwind.studio"
    ><Workspace /></ProfileSettingsPlayground
  >
</Story>

<Story name="Admin without a domain" asChild>
  <ProfileSettingsPlayground state="populated" memberRole="admin"
    ><Workspace /></ProfileSettingsPlayground
  >
</Story>

<Story name="Admin with a domain" asChild>
  <ProfileSettingsPlayground
    state="populated"
    memberRole="admin"
    emailDomain="northwind.studio"
    autoJoin
    ><Workspace /></ProfileSettingsPlayground
  >
</Story>

<Story name="Name save failed" asChild play={renamesWithFailure}>
  <ProfileSettingsPlayground state="populated" memberRole="owner" saveFails
    ><Workspace /></ProfileSettingsPlayground
  >
</Story>

<Story name="Phone" asChild globals={phone}>
  <ProfileSettingsPlayground state="populated" memberRole="owner" emailDomain="northwind.studio"
    ><Workspace /></ProfileSettingsPlayground
  >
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
