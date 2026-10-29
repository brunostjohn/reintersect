<script lang="ts">
  import type { PublicLinkWire } from "./types";
  import ViewerContentScope from "@reintersect/connect-svelte/components/ViewerContentScope";
  import ViewerConversionBanner from "@reintersect/connect-svelte/components/ViewerConversionBanner";
  import { m } from "@reintersect/copy/messages";
  import RecapAttribution from "@reintersect/recap-svelte/components/RecapAttribution";
  import { createQuery } from "@tanstack/svelte-query";
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import ConnectViewerFrame from "$lib/connectViewer/ConnectViewerFrame.svelte";
  import PublicChatView from "$lib/publicLinks/chat/PublicChatView.svelte";
  import PublicConversationView from "$lib/publicLinks/conversation/PublicConversationView.svelte";
  import PublicStoryView from "$lib/publicLinks/story/PublicStoryView.svelte";
  import { postBeacon } from "$lib/recapOpen";
  import { viewerCallQueryOptions } from "$lib/workspaceBanner/viewerCallQuery";
  import WorkspaceBanner from "$lib/workspaceBanner/WorkspaceBanner.svelte";
  import { publicLinkOpenBeaconUrl } from "./beacons";
  import { PUBLIC_LINK_THEME_COLOR } from "./meta";
  import PublicDecisionView from "./PublicDecisionView.svelte";
  import PublicLinkMasthead from "./PublicLinkMasthead.svelte";
  import PublicMessageView from "./PublicMessageView.svelte";
  import PublicPassportView from "./PublicPassportView.svelte";
  import PublicPostView from "./PublicPostView.svelte";
  import { snapshotSources } from "./snapshotSources";

  interface Props {
    link: PublicLinkWire;
    token: string;
    backendUrl: string;
    pagePath: string;
  }

  const { link, token, backendUrl, pagePath }: Props = $props();

  const viewerCall = createQuery(() =>
    viewerCallQueryOptions({ origin: page.url.origin, surface: "link", token, fetch }),
  );
  const member = $derived(viewerCall.data?.member === true);

  const sources = $derived(snapshotSources(link));
  const startHref = $derived(`${backendUrl}/public-links/${encodeURIComponent(token)}/start`);

  $effect(() => {
    postBeacon(publicLinkOpenBeaconUrl({ backendUrl, token }));
  });
</script>

{#snippet footer()}
  <div class="flex flex-col items-start gap-6">
    {#if !member}
      <ViewerConversionBanner workspace={link.workspace.name} start={{ href: startHref }} />
    {/if}
    <RecapAttribution label={m.public_links_viewer_attribution()} />
  </div>
{/snippet}

{#snippet memberBanner()}
  <WorkspaceBanner surface="link" {token} />
{/snippet}

{#if link.kind === "passport"}
  <PublicPassportView {link} {footer} {memberBanner} />
{:else}
  <ConnectViewerFrame themeColor={PUBLIC_LINK_THEME_COLOR} {footer}>
    <ViewerContentScope {backendUrl} resources={sources} homeHref={pagePath} navigate={goto}>
      <article class="flex min-w-0 flex-col gap-10 pt-2 sm:gap-14">
        <PublicLinkMasthead {link} />
        {#if link.kind === "post"}
          <PublicPostView {link} />
        {:else if link.kind === "decision"}
          <PublicDecisionView {link} />
        {:else if link.kind === "chatMessage"}
          <PublicMessageView {link} />
        {:else if link.kind === "chatConversation"}
          <PublicConversationView {link} />
        {:else if link.kind === "story"}
          <PublicStoryView {link} />
        {:else}
          <PublicChatView {link} />
        {/if}
      </article>
    </ViewerContentScope>
  </ConnectViewerFrame>

  {@render memberBanner()}
{/if}
