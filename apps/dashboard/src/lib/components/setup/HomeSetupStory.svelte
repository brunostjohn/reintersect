<script lang="ts">
  import HomeSetupWithSlackImport from "$lib/components/slackImport/home/HomeSetupWithSlackImport.svelte";
  import { useSlackImportHome } from "$lib/components/slackImport/home/slackImportHome.svelte";
  import { useSetupChecklist } from "./useSetupChecklist.svelte";

  const checklist = useSetupChecklist();
  const home = useSlackImportHome();
</script>

<HomeSetupWithSlackImport {checklist} {home} />
