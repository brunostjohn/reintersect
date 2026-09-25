<script lang="ts">
  import Check from "@lucide/svelte/icons/check";
  import Copy from "@lucide/svelte/icons/copy";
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
    `curl -X POST '${url}' -H 'Content-Type: application/json' -d '${SAMPLE_PAYLOAD}'`,
  );

  const copyUrl = async () => {
    try {
      await copyTextToClipboard(url);
      copied = true;
      toast.success("URL copied");
    } catch {
      toast.error("Couldn't copy the URL");
    }
  };
</script>

<div class="@container space-y-5">
  <div class="rounded-md border bg-muted/40 p-3">
    <code data-testid="app-stream-url" class="block break-all font-mono text-[13px]">{url}</code>
  </div>

  <div class="space-y-2">
    <p class="text-sm font-medium">Try it</p>
    <pre
      class="overflow-x-auto whitespace-pre-wrap break-all rounded-md border bg-muted/40 p-3 font-mono text-xs"
    >{curlSnippet}</pre>
  </div>

  <p class="text-[13px] text-muted-foreground">
    For GitHub, paste it as the payload URL with content type application/json and leave the secret
    empty. Events are detected automatically.
  </p>

  <div class="flex flex-col-reverse gap-2 @md:flex-row @md:justify-end">
    <Button type="button" variant="outline" onclick={onDone}>Done</Button>
    <Button type="button" class="bg-brand-600 text-white hover:bg-brand-700" onclick={copyUrl}>
      {#if copied}
        <Check class="size-4" />
        Copied
      {:else}
        <Copy class="size-4" />
        Copy URL
      {/if}
    </Button>
  </div>
</div>
