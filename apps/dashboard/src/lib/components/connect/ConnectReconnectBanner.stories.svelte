<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, within } from "storybook/test";
  import ConnectReconnectBannerPlayground from "./ConnectReconnectBannerPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Connect/Reconnect banner",
    component: ConnectReconnectBannerPlayground,
  });
</script>

<Story
  name="Invite waiting"
  args={{ state: "populated" }}
  play={async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByTestId("connect-reconnect-url")).toBeNull();
  }}
/>
<Story
  name="Loading shows no banner"
  args={{ state: "loading" }}
  play={async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByTestId("connect-reconnect-banner")).toBeNull();
  }}
/>
<Story
  name="Error shows no banner"
  args={{ state: "error" }}
  play={async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByTestId("connect-reconnect-banner")).toBeNull();
  }}
/>
<Story
  name="No reconnect channel shows no banner"
  args={{ state: "empty" }}
  play={async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByTestId("connect-reconnect-banner")).toBeNull();
  }}
/>
<Story name="Reconnected shows no banner" args={{ state: "connected" }} />
<Story
  name="Circle member shows no banner"
  args={{ state: "member" }}
  play={async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByTestId("connect-reconnect-banner")).toBeNull();
  }}
/>
<Story name="Invite link fails" args={{ state: "copyFails" }} />
<Story
  name="Phone width"
  args={{ state: "populated" }}
  globals={{ viewport: { value: "mobile2", isRotated: false } }}
/>
