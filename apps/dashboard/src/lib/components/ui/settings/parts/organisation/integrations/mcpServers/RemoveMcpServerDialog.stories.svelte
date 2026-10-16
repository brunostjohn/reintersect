<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import RemoveMcpServerDialog from "./RemoveMcpServerDialog.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Workspace integrations/Remove MCP server dialog",
  });
</script>

<Story name="Open">
  <RemoveMcpServerDialog open={true} name="Linear" onConfirm={() => undefined} />
</Story>
