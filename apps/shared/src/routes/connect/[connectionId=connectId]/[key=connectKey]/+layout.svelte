<script lang="ts">
  import type { LayoutProps } from "./$types";
  import ViewerAccount from "@reintersect/connect-svelte/components/ViewerAccount";
  import { page } from "$app/state";
  import ConnectViewerFrame from "$lib/connectViewer/ConnectViewerFrame.svelte";
  import { connectViewerSignOutPath } from "$lib/connectViewer/links";

  const { data, params, children }: LayoutProps = $props();

  const account = $derived(
    data.viewerSession !== null && page.data.viewerContent === true
      ? { ...data.viewerSession, signOutAction: connectViewerSignOutPath(params) }
      : null,
  );
</script>

{#snippet signedIn()}
  {#if account}
    <ViewerAccount {account} />
  {/if}
{/snippet}

<ConnectViewerFrame
  headerEnd={account === null ? undefined : signedIn}
  fill={page.data.viewerFill === true}
>
  {@render children()}
</ConnectViewerFrame>
