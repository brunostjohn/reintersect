<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import OrgPickerHeaderPlayground from "./OrgPickerHeaderPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Sidebar/Workspace picker",
    component: OrgPickerHeaderPlayground,
  });
</script>

<Story name="Populated" />
<Story name="Loading" args={{ state: "loading" }} />
<Story name="Error" args={{ state: "error" }} />
<Story name="Empty" args={{ state: "empty" }} />
<Story name="With logos" args={{ logos: true }} />

<Story name="Long workspace name" args={{ workspaceName: "Reintersect product and engineering" }} />
