<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, within } from "storybook/test";
  import DiscussButtonPlayground from "./DiscussButtonPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Circles/Apps/Move to circle button",
    component: DiscussButtonPlayground,
  });

  const phoneViewport = { viewport: { value: "mobile1", isRotated: false } };
</script>

<Story name="Default" />
<Story name="AlwaysVisible" args={{ alwaysVisible: true }} />
<Story
  name="Pending"
  args={{ alwaysVisible: true, pending: true }}
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const button = canvas.getByRole("button", { name: "Move to circle" });
    await userEvent.click(button);
    await expect(button).toBeDisabled();
  }}
/>
<Story name="Phone" args={{ alwaysVisible: true }} globals={phoneViewport} />
