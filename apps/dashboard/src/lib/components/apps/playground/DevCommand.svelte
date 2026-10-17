<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import CopyValue from "$lib/components/ui/settings/parts/apps/CopyValue.svelte";

  // i18n-ignore: shell command
  const DEV_COMMAND = "npx reintersect dev";
</script>

<CopyValue value={DEV_COMMAND} copyLabel={m.apps_manifest_copy_dev_command()} />
