<script lang="ts">
  import Copy from "@lucide/svelte/icons/copy";
  import Link2 from "@lucide/svelte/icons/link-2";
  import { m } from "@reintersect/copy/messages";
  import { Button, copyTextToClipboard } from "@reintersect/ui";
  import { toast } from "svelte-sonner";

  interface Props {
    url: string;
  }

  const { url }: Props = $props();

  const copy = () =>
    void copyTextToClipboard(url).then(
      () => toast.success(m.common_status_link_copied()),
      () => toast.error(m.common_feedback_couldnt_copy_link()),
    );
</script>

<div class="flex flex-col gap-2">
  <p class="text-[13px] font-medium leading-5">
    {m.chat_import_discord_people_join_link()}
  </p>
  <div class="flex h-11 items-center gap-2.5 rounded-xl border border-border/70 pl-3 pr-1.5">
    <Link2 class="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
    <span class="min-w-0 flex-1 select-all truncate text-[13px] text-muted-foreground" title={url}>
      {url}
    </span>
    <Button variant="outline" size="sm" class="h-8 shrink-0 gap-1.5 text-[13px]" onclick={copy}>
      <Copy class="size-3.5" aria-hidden="true" />
      {m.common_actions_copy_link()}
    </Button>
  </div>
</div>
