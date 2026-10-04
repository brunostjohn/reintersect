<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, within } from "storybook/test";
  import ConnectedWelcomePlayground from "./ConnectedWelcomePlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Connect/Welcome banner",
    component: ConnectedWelcomePlayground,
  });
</script>

<Story
  name="Populated"
  args={{ scenario: "populated" }}
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(
      await canvas.findByText("You're connected to Northwind. Everything they shared is here."),
    ).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Dismiss welcome" }));
    await expect(canvas.queryByTestId("connect-welcome-banner")).toBeNull();
  }}
/>
<Story name="Loading shows no banner" args={{ scenario: "loading" }} />
<Story name="Error shows no banner" args={{ scenario: "error" }} />
<Story name="Empty shows no banner" args={{ scenario: "empty" }} />
