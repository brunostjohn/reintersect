<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import DisconnectMcpServerDialog from "./DisconnectMcpServerDialog.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Workspace integrations/Disconnect MCP server dialog",
  });
</script>

<Story name="Open">
  <DisconnectMcpServerDialog open={true} name="Linear" onConfirm={() => undefined} />
</Story>
