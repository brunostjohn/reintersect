<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { Button, type ButtonSize } from "#lib/components/ui/button/index.js";
  import { Check, Copy } from "@lucide/svelte";
  import { toast } from "svelte-sonner";

  type Props = {
    llmsTxtUrl: string;
    size?: ButtonSize;
  };

  let { llmsTxtUrl, size = "sm" }: Props = $props();

  let copied = $state(false);

  async function copyMarkdown() {
    try {
      const response = await fetch(llmsTxtUrl);
      if (!response.ok) throw new Error("Failed to fetch markdown content");

      const markdown = await response.text();
      await navigator.clipboard.writeText(markdown);

      copied = true;
      toast.success(m.ui_copy_markdown_copied());

      setTimeout(() => {
        copied = false;
      }, 2000);
    } catch (error) {
      console.error("Failed to copy markdown:", error);
      toast.error(m.ui_copy_markdown_failed());
    }
  }
</script>

<Button
  variant="secondary"
  onclick={copyMarkdown}
  class="gap-2"
  aria-label={m.ui_copy_markdown_label()}
  {size}
>
  {#if copied}
    <Check class="size-4" />
  {:else}
    <Copy class="size-4" />
  {/if}
  <span>{m.ui_copy_markdown_button()}</span>
</Button>
