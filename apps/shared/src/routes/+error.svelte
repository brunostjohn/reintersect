<script lang="ts">
  import JoinInvalid from "@reintersect/connect-svelte/components/JoinInvalid";
  import ViewerInvalid from "@reintersect/connect-svelte/components/ViewerInvalid";
  import { joinInvalidCopy } from "@reintersect/connect-svelte/join";
  import { m } from "@reintersect/copy/messages";
  import { MetaTags } from "svelte-meta-tags";
  import { page } from "$app/state";
  import { isConnectJoinPath } from "$lib/connectJoin/links";
  import { joinTransitMeta } from "$lib/connectJoin/meta";
  import ConnectViewerFrame from "$lib/connectViewer/ConnectViewerFrame.svelte";
  import { isConnectViewerPath } from "$lib/connectViewer/links";
  import { SHARED_ROBOTS } from "$lib/constants";
  import { sharedErrorState } from "$lib/errorCopy";
  import PublicLinkEmbedState from "$lib/publicLinks/embed/PublicLinkEmbedState.svelte";
  import PublicLinkStateView from "$lib/publicLinks/PublicLinkStateView.svelte";
  import { isPublicLinkEmbedPath, isPublicLinkPath } from "$lib/publicLinks/paths";
  import RecapStateView from "$lib/RecapStateView.svelte";
  import { resolveShareOrigin } from "$lib/serviceOrigins";

  const origin = $derived(
    resolveShareOrigin({
      deploymentEnvironment: import.meta.env.APP_DEPLOYMENT_ENV,
      location: page.url,
    }),
  );
  const deadViewerLink = $derived(page.status === 404 && isConnectViewerPath(page.url.pathname));
  const deadInviteLink = $derived(page.status === 404 && isConnectJoinPath(page.url.pathname));
  const publicLink = $derived(isPublicLinkPath(page.url.pathname));
  const publicLinkEmbed = $derived(isPublicLinkEmbedPath(page.url.pathname));
  const publicLinkState = $derived(page.status === 404 ? "Missing" : "Unavailable");

  const unknownInvite = joinInvalidCopy({ reason: "unknown" });
</script>

{#if deadViewerLink}
  <MetaTags title={m.connect_og_link_invalid_title()} robots={SHARED_ROBOTS} />

  <ConnectViewerFrame>
    <ViewerInvalid />
  </ConnectViewerFrame>
{:else if deadInviteLink}
  <MetaTags {...joinTransitMeta(unknownInvite.title)} />

  <ConnectViewerFrame>
    <JoinInvalid {...unknownInvite} />
  </ConnectViewerFrame>
{:else if publicLinkEmbed}
  <PublicLinkEmbedState state={publicLinkState} />
{:else if publicLink}
  <PublicLinkStateView
    state={publicLinkState}
    status={page.status}
    shareOrigin={origin}
    pagePath={page.url.pathname}
  />
{:else}
  <RecapStateView
    kind={sharedErrorState(page.status, page.error?.kind)}
    status={page.status}
    token={page.params.id}
    {origin}
    path={page.url.pathname}
    search={page.url.search}
  />
{/if}
