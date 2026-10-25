<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import BrowserTabPlayground from "./BrowserTabPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Panel/Browser tab",
    component: BrowserTabPlayground,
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
</script>

<Story name="Showing a preview" args={{ scenario: "live" }} />
<Story name="Back and forward" args={{ scenario: "history" }} />
<Story name="Choosing a preview" args={{ scenario: "choose" }} />
<Story name="No previews yet" args={{ scenario: "empty" }} />
<Story name="Waiting for the app" args={{ scenario: "waiting" }} />
<Story name="Sandbox asleep" args={{ scenario: "idle" }} />
<Story name="Preview gone" args={{ scenario: "gone" }} />
<Story name="Failed to load" args={{ scenario: "failed" }} />
<Story name="Loading" args={{ scenario: "loading" }} />
<Story
  name="Phone"
  args={{ scenario: "live", phone: true }}
  globals={{ viewport: { value: "phone390", isRotated: false } }}
/>
