<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, within } from "storybook/test";
  import SettingsCirclesPlayground from "./SettingsCirclesPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Your circles",
    component: SettingsCirclesPlayground,
    parameters: {
      layout: "fullscreen",
      viewport: {
        options: {
          phone390: {
            name: "Phone 390 x 844",
            styles: { width: "390px", height: "844px" },
            type: "mobile",
          },
        },
      },
    },
  });

  const phoneViewport = { viewport: { value: "phone390", isRotated: false } };
</script>

<Story
  name="Connected, paused, external and private circles"
  play={async ({ canvasElement }) => {
  const canvas = within(canvasElement);
  await expect(canvas.getByText("Your circles", { exact: true })).toBeInTheDocument();
  await expect(canvas.getByText("External circles", { exact: true })).toBeInTheDocument();
  const marks = (name: RegExp) => canvas.getByRole("link", { name }).textContent ?? "";
  await expect(marks(/Rocicorp/)).toContain("Connected circle");
  await expect(marks(/Hooli/)).toContain("Paused");
  await expect(marks(/Northwind/)).toContain("Disconnected");
  await expect(marks(/Launch partners/)).toContain("External circle");
  await expect(marks(/Globex pilot/)).toContain("External circle");
  await expect(marks(/Design/)).not.toContain("External circle");
}}
/>
<Story name="Loading lists no circles" args={{ state: "loading" }} />
<Story name="Error lists no circles" args={{ state: "error" }} />
<Story name="Empty lists no circles" args={{ state: "empty" }} />
<Story
  name="Phone, connected, paused, external and private circles"
  args={{ surface: "phone" }}
  globals={phoneViewport}
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const internal = within(canvas.getByRole("navigation", { name: "Your circles settings" }));
    const external = within(canvas.getByRole("navigation", { name: "External circles settings" }));
    await expect(internal.getByRole("link", { name: /Design/ })).toBeInTheDocument();
    await expect(external.getByRole("link", { name: /Launch partners/ })).toBeInTheDocument();
    await expect(external.queryByRole("link", { name: /Design/ })).not.toBeInTheDocument();
  }}
/>
<Story name="Phone, empty" args={{ surface: "phone", state: "empty" }} globals={phoneViewport} />
<Story
  name="Phone, loading"
  args={{ surface: "phone", state: "loading" }}
  globals={phoneViewport}
/>
<Story name="Phone, error" args={{ surface: "phone", state: "error" }} globals={phoneViewport} />
