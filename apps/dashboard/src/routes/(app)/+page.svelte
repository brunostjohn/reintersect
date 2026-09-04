<script lang="ts">
  import { NotificationsList } from "$lib/components/notifications";
  import { HomeSetup } from "$lib/components/setup";
</script>

<div class="flex flex-col gap-6 p-4 sm:p-6 lg:gap-8 lg:p-8 xl:gap-10 xl:p-16">
  <HomeSetup />
  <NotificationsList />
</div>
