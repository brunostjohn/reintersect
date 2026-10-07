<script lang="ts">
  import type { PageProps } from "./$types";
  import ViewerGate from "@reintersect/connect-svelte/components/ViewerGate";
  import ViewerInvalid from "@reintersect/connect-svelte/components/ViewerInvalid";
  import { m } from "@reintersect/copy/messages";
  import { connectViewPath } from "@reintersect/effect/schema/permalinkUrls";
  import { MetaTags } from "svelte-meta-tags";
  import { invalidateAll } from "$app/navigation";
  import { page } from "$app/state";
  import { connectTitleMeta } from "$lib/connectMeta";
  import { connectCircleOgPath } from "$lib/connectOg";
  import { connectViewerSignInPath } from "$lib/connectViewer/links";
  import { viewerGateMeta, viewerStateMeta } from "$lib/connectViewer/meta";
  import { dashboardOrigin, shareOriginFor } from "$lib/serviceOrigins";

  const { data }: PageProps = $props();

  const view = $derived({ connectionId: data.connectionId, key: data.key });
  const statePage = $derived({
    pagePath: connectViewPath(view),
    imagePath: connectCircleOgPath(view),
    shareOrigin: shareOriginFor(page.url),
  });
  const meta = $derived.by(() => {
    if (data.failure === "invalid") return viewerStateMeta({ ...statePage, state: "linkInvalid" });

    return data.gate === null
      ? connectTitleMeta(m.connect_viewer_load_failed())
      : viewerGateMeta({ ...statePage, gate: data.gate });
  });
</script>

<MetaTags {...meta} />

{#if data.failure === "invalid"}
  <ViewerInvalid />
{:else}
  <ViewerGate
    gate={data.gate ?? undefined}
    outcome={data.outcome}
    signInHref={connectViewerSignInPath({ ...view, returnTo: null })}
    appHref={dashboardOrigin()}
    loadFailed={data.failure === "failed"}
    onRetry={() => void invalidateAll()}
  />
{/if}
