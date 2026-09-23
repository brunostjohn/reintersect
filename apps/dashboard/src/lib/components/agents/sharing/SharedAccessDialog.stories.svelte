<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import SharedAccessDialogPlayground from "./SharedAccessDialogPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Shared access dialog",
    component: SharedAccessDialogPlayground,
    parameters: { layout: "fullscreen" },
  });
</script>

<Story
  name="Populated"
  parameters={{
    docs: {
      description: {
        story:
          "Opened from the conversation actions menu on phones and tablets, where the topbar has no Share button. Owners can add people or circles from here.",
      },
    },
  }}
/>
<Story name="Guest" args={{ viewer: "guest" }} />
<Story name="Loading" args={{ state: "loading" }} />
<Story name="Error" args={{ state: "error" }} />
<Story name="Empty" args={{ state: "empty" }} />
