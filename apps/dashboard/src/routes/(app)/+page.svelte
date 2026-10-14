<script lang="ts">
  import UpcomingCalls from "$lib/components/calls/home/UpcomingCalls.svelte";
  import { useChatImportHome } from "$lib/components/chatImport/home/chatImportHome.svelte";
  import HomeSetupWithChatImport from "$lib/components/chatImport/home/HomeSetupWithChatImport.svelte";
  import HomeV2 from "$lib/components/home/HomeV2.svelte";
  import { NotificationsList } from "$lib/components/notifications";
  import { useSetupChecklist } from "$lib/components/setup";
  import { useCircleChatFlag } from "$lib/hooks/useCircleChatFlag.svelte";
  import { useAppStartupReady } from "$lib/stores/appStartup.svelte";

  const checklist = useSetupChecklist();
  const chatImport = useChatImportHome();
  const flag = useCircleChatFlag();

  useAppStartupReady(() => flag.resolved, "home.flag");
</script>

{#if flag.resolved}
  <div class="flex flex-col gap-6 p-4 sm:p-6 lg:gap-8 lg:p-8 xl:gap-10 xl:p-16">
    <UpcomingCalls />
    <HomeSetupWithChatImport {checklist} home={chatImport} />
    {#if flag.flagValue}
      <HomeV2 />
    {:else}
      <NotificationsList />
    {/if}
  </div>
{/if}
