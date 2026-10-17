<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import AppTabPlayground from "./AppTabPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Panel/App tab",
    component: AppTabPlayground,
    parameters: {
      layout: "centered",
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

  const openSwitcher = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await userEvent.click(
      await within(canvasElement).findByRole("button", { name: /switch app/i }),
    );
  };

  const deployNextVersion = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);

    await canvas.findByText("v3");
    await userEvent.click(canvas.getByRole("button", { name: "Deploy the next version" }));
    await waitFor(() => expect(canvas.getByText("v4")).toBeTruthy());
  };
</script>

<Story name="One app" args={{ scenario: "one" }} />
<Story name="Several apps" args={{ scenario: "several" }} />
<Story name="Several apps, switcher open" args={{ scenario: "several" }} play={openSwitcher} />
<Story name="Loading" args={{ scenario: "loading" }} />
<Story name="Error" args={{ scenario: "error" }} />
<Story
  name="Live version swap"
  args={{ scenario: "one", swappable: true }}
  play={deployNextVersion}
/>
<Story
  name="Phone"
  args={{ scenario: "several", phone: true }}
  globals={{ viewport: { value: "phone390", isRotated: false } }}
/>
