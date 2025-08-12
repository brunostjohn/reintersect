<script lang="ts">
  import { FakeAssPostBox } from "$lib/components/home";
  import { useSession } from "$lib/hooks";
  import HelloAlphaTester from "$lib/components/HelloAlphaTester.svelte";
  import { NotificationsList } from "$lib/components/notifications";

  const session = useSession();
</script>

{#if session?.user?.firstName}
  <div class="flex flex-col gap-10 p-16">
    <!-- <h1 class="text-6xl font-bold">Welcome back {session.user?.firstName}.</h1> -->
    <FakeAssPostBox />
    <!-- <HelloAlphaTester /> -->
    <NotificationsList />
  </div>
{/if}
