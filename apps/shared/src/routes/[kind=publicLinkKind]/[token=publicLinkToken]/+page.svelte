<script lang="ts">
  import type { PageProps } from "./$types";
  import { MetaTags } from "svelte-meta-tags";
  import { publicLinkMetaTags } from "$lib/publicLinks/meta";
  import PublicLinkPage from "$lib/publicLinks/PublicLinkPage.svelte";
  import PublicLinkStateView from "$lib/publicLinks/PublicLinkStateView.svelte";

  const STATE_STATUS = { Missing: 404, Unavailable: 503 } as const;

  const { data, params }: PageProps = $props();
</script>

{#if data.state._tag === "Ready"}
  <MetaTags {...publicLinkMetaTags({ ...data, link: data.state.link })} />

  <PublicLinkPage
    link={data.state.link}
    token={params.token}
    backendUrl={data.backendUrl}
    pagePath={data.pagePath}
  />
{:else}
  <PublicLinkStateView
    state={data.state._tag}
    status={STATE_STATUS[data.state._tag]}
    shareOrigin={data.shareOrigin}
    pagePath={data.pagePath}
  />
{/if}
