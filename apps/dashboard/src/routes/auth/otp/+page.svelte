<script lang="ts">
  import { page } from "$app/state";
  import { OTPForm } from "$lib/components/auth";
  import DomainWorkspaceBadge from "$lib/components/auth/DomainWorkspaceBadge.svelte";

  const domainWorkspace = $derived(page.state.domainWorkspace);
</script>

<div class="flex flex-col gap-6">
  {#if domainWorkspace}
    <DomainWorkspaceBadge workspace={domainWorkspace} />
  {/if}

  <OTPForm />
</div>
