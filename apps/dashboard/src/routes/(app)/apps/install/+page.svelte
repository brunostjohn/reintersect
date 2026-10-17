<script lang="ts">
  import type { PageProps } from "./$types";
  import CodeXml from "@lucide/svelte/icons/code-xml";
  import Unlink from "@lucide/svelte/icons/unlink";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import ConsentNotice from "./ConsentNotice.svelte";
  import DirectInstallRoute from "./DirectInstallRoute.svelte";
  import InstallRoute from "./InstallRoute.svelte";
  import PublishRoute from "./PublishRoute.svelte";
  import ReconsentRoute from "./ReconsentRoute.svelte";

  const { data }: PageProps = $props();

  const framed = window.self !== window.top;
</script>

<div class="mx-auto flex w-full max-w-2xl flex-col px-4 pb-16 pt-8 sm:px-6 sm:pt-14">
  {#if framed}
    <ConsentNotice
      icon={CodeXml}
      tone="warning"
      title={m.apps_install_framed_title()}
      body={m.apps_install_framed_body()}
    >
      <Button href={page.url.href} target="_blank" rel="noopener noreferrer" variant="outline">
        {m.apps_install_framed_open()}
      </Button>
    </ConsentNotice>
  {:else if data.target._tag === "install"}
    {#key data.target.link}
      <InstallRoute link={data.target.link} />
    {/key}
  {:else if data.target._tag === "reconsent"}
    {#key data.target.installId}
      <ReconsentRoute installId={data.target.installId} />
    {/key}
  {:else if data.target._tag === "publish"}
    {#key data.target.requestId}
      <PublishRoute requestId={data.target.requestId} />
    {/key}
  {:else if data.target._tag === "direct"}
    {#key data.target.appId}
      <DirectInstallRoute appId={data.target.appId} />
    {/key}
  {:else}
    <ConsentNotice
      icon={Unlink}
      tone="warning"
      title={m.apps_install_invalid_title()}
      body={m.apps_install_invalid_incomplete()}
    >
      <Button href={resolve("/")} variant="outline">{m.apps_install_back_home()}</Button>
    </ConsentNotice>
  {/if}
</div>
