<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { Button, copyTextToClipboard } from "@reintersect/ui";
  import CopyFeedbackButton from "$lib/components/copyFeedback/CopyFeedbackButton.svelte";

  interface Props {
    url: string;
    onDone: () => void;
  }

  const { url, onDone }: Props = $props();

  const SAMPLE_PAYLOAD = '{"body":"Deploy finished","thread_key":"deploy-42"}';

  const curlSnippet = $derived(
    // i18n-ignore: shell command sample
    `curl -X POST '${url}' -H 'Content-Type: application/json' -d '${SAMPLE_PAYLOAD}'`,
  );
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
    <CopyFeedbackButton
      class="bg-brand-600 text-white hover:bg-brand-700"
      iconTone="inherit"
      label={m.settings_circle_apps_copy_url()}
      errorToast={m.settings_circle_apps_copy_url_failed()}
      copy={() => copyTextToClipboard(url)}
    >
      {m.settings_circle_apps_copy_url()}
    </CopyFeedbackButton>
  </div>
</div>
