<script lang="ts">
  import { useChatImportHome } from "$lib/components/chatImport/home/chatImportHome.svelte";
  import HomeSetupWithChatImport from "$lib/components/chatImport/home/HomeSetupWithChatImport.svelte";
  import { useSetupChecklist } from "./useSetupChecklist.svelte";

  const checklist = useSetupChecklist();
  const home = useChatImportHome();
</script>

<HomeSetupWithChatImport {checklist} {home} />
