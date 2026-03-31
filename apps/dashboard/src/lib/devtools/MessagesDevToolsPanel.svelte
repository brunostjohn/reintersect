<script lang="ts">
  import { page } from "$app/state";
  import DevMessageSender from "$lib/components/dms/DevMessageSender.svelte";

  const { id } = page.params;
</script>

{#if id}
  <DevMessageSender toMemberId={id} />
{/if}
