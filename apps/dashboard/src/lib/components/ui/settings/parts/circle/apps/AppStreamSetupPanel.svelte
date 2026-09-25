<script lang="ts">
  import Check from "@lucide/svelte/icons/check";
  import Copy from "@lucide/svelte/icons/copy";
  import { m } from "@reintersect/copy/messages";
  import { Button, copyTextToClipboard } from "@reintersect/ui";
  import { toast } from "svelte-sonner";

  interface Props {
    url: string;
    onDone: () => void;
  }

  const { url, onDone }: Props = $props();

  const SAMPLE_PAYLOAD = '{"body":"Deploy finished","thread_key":"deploy-42"}';

  let copied = $state(false);

  const curlSnippet = $derived(
    // i18n-ignore: shell command sample
    `curl -X POST '${url}' -H 'Content-Type: application/json' -d '${SAMPLE_PAYLOAD}'`,
  );

  const copyUrl = async () => {
    try {
      await copyTextToClipboard(url);
      copied = true;
      toast.success(m.settings_circle_apps_url_copied());
    } catch {
      toast.error(m.settings_circle_apps_copy_url_failed());
    }
  };
</script>

<div class="@container space-y-5">
  <div class="rounded-md border bg-muted/40 p-3">
    <code data-testid="app-stream-url" class="block break-all font-mono text-[13px]">{url}</code>
  </div>

  <div class="space-y-2">
    <p class="text-sm font-medium">{m.settings_circle_apps_setup_try_it()}</p>
    <pre
      class="overflow-x-auto whitespace-pre-wrap break-all rounded-md border bg-muted/40 p-3 font-mono text-xs"
    >{curlSnippet}</pre>
  </div>

  <p class="text-[13px] text-muted-foreground">
    {m.settings_circle_apps_setup_github_hint()}
  </p>

  <div class="flex flex-col-reverse gap-2 @md:flex-row @md:justify-end">
    <Button type="button" variant="outline" onclick={onDone}>{m.common_actions_done()}</Button>
    <Button type="button" class="bg-brand-600 text-white hover:bg-brand-700" onclick={copyUrl}>
      {#if copied}
        <Check class="size-4" />
        {m.common_status_copied()}
      {:else}
        <Copy class="size-4" />
        {m.settings_circle_apps_copy_url()}
      {/if}
    </Button>
  </div>
</div>
