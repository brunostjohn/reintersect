<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, within } from "storybook/test";
  import IntegrationBlockPendingStoryHarness from "#svelte/nodes/integrationBlock/stories/IntegrationBlockPendingStoryHarness.svelte";

  const { Story } = defineMeta({
    title: "Tiptap/Integration block/Pending insert",
    component: IntegrationBlockPendingStoryHarness,
  });

  const LONG_TITLE =
    "Roll back payments-api to the last healthy deploy and page whoever is on call";

  const NO_ICON = { name: "Standup Bot" };
</script>

<Story
  name="Pending"
  play={async ({ canvasElement }) => {
    const pending = canvasElement.querySelector("[data-integration-block-pending]");

    await expect(pending?.getAttribute("aria-busy")).toBe("true");
    await expect(within(canvasElement).getByText("via Acme Deploys")).toBeVisible();
  }}
/>
<Story name="Pending, dark" args={{ theme: "dark" }} />
<Story name="Pending without an app icon" args={{ app: NO_ICON }} />
<Story name="Pending without an app icon, dark" args={{ app: NO_ICON, theme: "dark" }} />
<Story name="Long title, narrow" args={{ title: LONG_TITLE, width: "narrow" }} />
<Story name="In a post" args={{ placement: "post" }} />
<Story name="In a post, dark" args={{ placement: "post", theme: "dark" }} />
<Story name="Fills in place" args={{ placement: "filling" }} />
<Story name="Fills in place, dark" args={{ placement: "filling", theme: "dark" }} />
