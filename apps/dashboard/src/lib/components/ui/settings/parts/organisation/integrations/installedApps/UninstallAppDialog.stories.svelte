<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import UninstallAppDialog from "./UninstallAppDialog.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Workspace integrations/Uninstall app dialog",
  });
</script>

<Story name="Open">
  <UninstallAppDialog open={true} appName="Hubble" onConfirm={() => undefined} />
</Story>

<Story name="Long app name">
  <UninstallAppDialog
    open={true}
    appName="Quarterly planning and release coordination"
    onConfirm={() => undefined}
  />
</Story>
