<script lang="ts">
  import type { PublicLinkStateMetaOptions } from "./meta";
  import { MetaTags } from "svelte-meta-tags";
  import RecapStateScreen from "$lib/RecapStateScreen.svelte";
  import { publicLinkStateCopy, publicLinkStateMeta } from "./meta";

  interface Props {
    state: PublicLinkStateMetaOptions["state"];
    status: number;
    shareOrigin: string;
    pagePath: string;
  }

  const { state, status, shareOrigin, pagePath }: Props = $props();

  const meta = $derived(publicLinkStateMeta({ state, shareOrigin, pagePath }));
</script>

<MetaTags {...meta} />

<RecapStateScreen
  view={state === "Missing" ? "missing" : "failed"}
  processing={null}
  lost={false}
  {status}
  retryHref={pagePath}
  copy={publicLinkStateCopy(state)}
/>
