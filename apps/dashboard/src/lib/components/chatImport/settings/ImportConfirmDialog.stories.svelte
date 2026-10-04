<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ImportConfirmDialog from "./ImportConfirmDialog.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Slack import/Settings confirm dialog",
    component: ImportConfirmDialog,
  });

  const noop = () => undefined;
</script>

<Story asChild name="Delete export">
  <ImportConfirmDialog
    open
    title={m.settings_imports_delete_title({ provider: "slack" })}
    description={m.settings_imports_delete_description({ files: "2 files", size: "1.14 GB" })}
    keepLabel={m.common_actions_cancel()}
    confirmLabel={m.settings_imports_delete_confirm()}
    onConfirm={noop}
  />
</Story>

<Story asChild name="Cancel import">
  <ImportConfirmDialog
    open
    title={m.settings_imports_cancel_title({ provider: "slack" })}
    description={m.settings_imports_cancel_description()}
    keepLabel={m.settings_imports_cancel_keep()}
    confirmLabel={m.settings_imports_cancel_cta()}
    onConfirm={noop}
  />
</Story>
