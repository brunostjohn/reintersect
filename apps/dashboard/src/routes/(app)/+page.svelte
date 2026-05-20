<script lang="ts">
  // import { FakeAssPostBox } from "$lib/components/home";
  // import HelloAlphaTester from "$lib/components/HelloAlphaTester.svelte";
  import { NotificationsList } from "$lib/components/notifications";
</script>

<div class="flex flex-col gap-6 p-4 sm:p-6 lg:gap-8 lg:p-8 xl:gap-10 xl:p-16">
  <!-- <h1 class="text-6xl font-bold">Welcome back {session.user?.firstName}.</h1> -->
  <!-- <FakeAssPostBox /> -->
  <!-- <HelloAlphaTester /> -->
  <NotificationsList />
</div>
