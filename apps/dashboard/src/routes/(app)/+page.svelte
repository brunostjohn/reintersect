<script lang="ts">
  import UpcomingCalls from "$lib/components/calls/home/UpcomingCalls.svelte";
  import { useChatImportHome } from "$lib/components/chatImport/home/chatImportHome.svelte";
  import HomeSetupWithChatImport from "$lib/components/chatImport/home/HomeSetupWithChatImport.svelte";
  import { NotificationsList } from "$lib/components/notifications";
  import { useSetupChecklist } from "$lib/components/setup";

  const checklist = useSetupChecklist();
  const chatImport = useChatImportHome();
</script>

<div class="flex flex-col gap-6 p-4 sm:p-6 lg:gap-8 lg:p-8 xl:gap-10 xl:p-16">
  <UpcomingCalls />
  <HomeSetupWithChatImport {checklist} home={chatImport} />
  <NotificationsList />
</div>
