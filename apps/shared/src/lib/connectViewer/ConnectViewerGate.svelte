<script lang="ts">
  import type { ViewerGateOutcome } from "@reintersect/connect-svelte/types";
  import type { ConnectViewPathOptions } from "@reintersect/effect/schema/permalinkUrls";
  import ViewerGate from "@reintersect/connect-svelte/components/ViewerGate";
  import { viewerGateQuery } from "@reintersect/connect-svelte/queries";
  import { m } from "@reintersect/copy/messages";
  import { createQuery } from "@tanstack/svelte-query";
  import { MetaTags } from "svelte-meta-tags";
  import { page } from "$app/state";
  import { connectTitleMeta } from "$lib/connectMeta";
  import { dashboardOrigin, shareOriginFor } from "$lib/serviceOrigins";
  import { connectViewerSignInPath } from "./links";
  import { viewerGateMeta } from "./meta";

  interface Props {
    view: ConnectViewPathOptions;
    apiUrl: string;
    outcome: ViewerGateOutcome;
    returnTo: string;
    pagePath: string;
    imagePath: string;
  }

  const { view, apiUrl, outcome, returnTo, pagePath, imagePath }: Props = $props();

  const gateQuery = createQuery(() => ({
    ...viewerGateQuery({ ...view, apiUrl, fetch }),
    retryOnMount: false,
  }));

  const meta = $derived(
    gateQuery.data === undefined
      ? connectTitleMeta(m.connect_viewer_load_failed())
      : viewerGateMeta({
          gate: gateQuery.data,
          pagePath,
          imagePath,
          shareOrigin: shareOriginFor(page.url),
        }),
  );
</script>

<MetaTags {...meta} />

<ViewerGate
  gate={gateQuery.data}
  {outcome}
  signInHref={connectViewerSignInPath({ ...view, returnTo })}
  appHref={dashboardOrigin()}
  loadFailed={gateQuery.data === undefined && gateQuery.isError}
  onRetry={() => void gateQuery.refetch()}
/>
