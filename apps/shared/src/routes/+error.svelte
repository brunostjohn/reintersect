<script lang="ts">
  import { page } from "$app/state";
  import { sharedErrorState } from "$lib/errorCopy";
  import RecapStateView from "$lib/RecapStateView.svelte";
  import { resolveShareOrigin } from "$lib/serviceOrigins";

  const origin = $derived(
    resolveShareOrigin({
      deploymentEnvironment: import.meta.env.APP_DEPLOYMENT_ENV,
      location: page.url,
    }),
  );
</script>

<RecapStateView
  kind={sharedErrorState(page.status, page.error?.kind)}
  status={page.status}
  token={page.params.id}
  {origin}
  path={page.url.pathname}
  search={page.url.search}
/>
