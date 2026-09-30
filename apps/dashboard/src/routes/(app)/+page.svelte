<script lang="ts">
  import UpcomingCalls from "$lib/components/calls/home/UpcomingCalls.svelte";
  import { NotificationsList } from "$lib/components/notifications";
  import { useSetupChecklist } from "$lib/components/setup";
  import HomeSetupWithSlackImport from "$lib/components/slackImport/home/HomeSetupWithSlackImport.svelte";
  import { useSlackImportHome } from "$lib/components/slackImport/home/slackImportHome.svelte";

  const checklist = useSetupChecklist();
  const slackImport = useSlackImportHome();
</script>

<div class="flex flex-col gap-6 p-4 sm:p-6 lg:gap-8 lg:p-8 xl:gap-10 xl:p-16">
  <UpcomingCalls />
  <HomeSetupWithSlackImport {checklist} home={slackImport} />
  <NotificationsList />
</div>
