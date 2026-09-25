<script lang="ts">
  import FileText from "@lucide/svelte/icons/file-text";
  import Pencil from "@lucide/svelte/icons/pencil";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { testIdProps } from "$lib/utils";

  interface Props {
    onStartConversation: () => void;
  }

  const { onStartConversation }: Props = $props();
</script>

<div class="flex flex-col items-center pb-24 pt-[88px] text-center" {...testIdProps("draftsEmpty")}>
  <div class="flex size-14 items-center justify-center rounded-xl border border-border bg-muted/40">
    <FileText class="size-6 text-muted-foreground" strokeWidth={1.75} />
  </div>
  <h2 class="mt-5 text-lg font-semibold tracking-[-0.015em] text-foreground">
    {m.composer_drafts_empty_title()}
  </h2>
  <p class="mt-2 max-w-[380px] text-sm leading-[1.6] text-muted-foreground [text-wrap:pretty]">
    {m.composer_drafts_empty_description()}
  </p>
  <Button class="mt-[22px]" onclick={onStartConversation}>
    <Pencil class="size-3.5" />
    {m.composer_drafts_empty_start()}
  </Button>
</div>
