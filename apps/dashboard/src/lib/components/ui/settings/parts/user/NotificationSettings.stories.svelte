<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, within } from "storybook/test";
  import NotificationSettings from "./NotificationSettings.svelte";
  import NotificationSettingsPlayground from "./NotificationSettingsPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Notifications",
    parameters: { layout: "fullscreen" },
  });

  const phone = { viewport: { value: "mobile1", isRotated: false } };
  const light = { darkMode: { current: "light" } };

  const turnsOn = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);
    const toggle = await canvas.findByRole("switch", { name: /Push notifications/ });

    await userEvent.click(toggle);
    await expect(await canvas.findByText(m.settings_user_push_on_hint())).toBeVisible();
  };
</script>

<Story name="Off" play={turnsOn}>
  <NotificationSettingsPlayground push="off"
    ><NotificationSettings /></NotificationSettingsPlayground
  >
</Story>

<Story name="Off, light" parameters={light}>
  <NotificationSettingsPlayground push="off"
    ><NotificationSettings /></NotificationSettingsPlayground
  >
</Story>

<Story name="On">
  <NotificationSettingsPlayground push="on"
    ><NotificationSettings /></NotificationSettingsPlayground
  >
</Story>

<Story name="Checking">
  <NotificationSettingsPlayground push="checking"
    ><NotificationSettings /></NotificationSettingsPlayground
  >
</Story>

<Story name="Blocked">
  <NotificationSettingsPlayground push="blocked"
    ><NotificationSettings /></NotificationSettingsPlayground
  >
</Story>

<Story name="Error">
  <NotificationSettingsPlayground push="error"
    ><NotificationSettings /></NotificationSettingsPlayground
  >
</Story>

<Story name="Unsupported browser">
  <NotificationSettingsPlayground push="unsupported"
    ><NotificationSettings /></NotificationSettingsPlayground
  >
</Story>

<Story name="Desktop app">
  <NotificationSettingsPlayground push="desktop"
    ><NotificationSettings /></NotificationSettingsPlayground
  >
</Story>

<Story name="Phone" globals={phone}>
  <NotificationSettingsPlayground push="on"
    ><NotificationSettings /></NotificationSettingsPlayground
  >
</Story>
