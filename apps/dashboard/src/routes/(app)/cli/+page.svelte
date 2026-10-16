<script lang="ts">
  import type { PageProps } from "./$types";
  import CodeXml from "@lucide/svelte/icons/code-xml";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import { useTitle } from "$lib/hooks";
  import CliApproval from "./CliApproval.svelte";
  import CliCodeEntry from "./CliCodeEntry.svelte";
  import CliNotice from "./CliNotice.svelte";

  const { data }: PageProps = $props();

  const framed = window.self !== window.top;

  const openCode = (code: string) => {
    const url = new URL(page.url);

    url.searchParams.set("code", code);
    void goto(url);
  };

  useTitle((titleStore) => {
    titleStore.title = m.apps_cli_page_title();
  });
</script>

<div class="mx-auto flex w-full max-w-lg flex-col px-4 pb-16 pt-8 sm:px-6 sm:pt-14">
  {#if framed}
    <CliNotice
      icon={CodeXml}
      tone="warning"
      title={m.apps_cli_framed_title()}
      body={m.apps_cli_framed_body()}
    >
      <Button href={page.url.href} target="_blank" rel="noopener noreferrer" variant="outline">
        {m.apps_cli_framed_open()}
      </Button>
    </CliNotice>
  {:else if data.code}
    {#key data.code}
      <CliApproval code={data.code} />
    {/key}
  {:else}
    <CliCodeEntry oncode={openCode} />
  {/if}
</div>
