<script lang="ts">
  import FilesIcon from "@lucide/svelte/icons/files";
  import LinkIcon from "@lucide/svelte/icons/link";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";

  interface Props {
    links: boolean;
    filtered: boolean;
    onclear: () => void;
  }

  const { links, filtered, onclear }: Props = $props();
</script>

{#if filtered}
  <div
    class="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 px-6 py-16 text-center"
    data-files-no-match=""
  >
    <div class="flex max-w-xs flex-col gap-1">
      <p class="text-sm font-medium text-foreground">
        {links ? m.circle_chat_views_files_links_no_match() : m.circle_chat_views_files_no_match()}
      </p>
      <p class="text-pretty text-[13px] leading-5 text-muted-foreground">
        {links
          ? m.circle_chat_views_files_links_no_match_body()
          : m.circle_chat_views_files_no_match_body()}
      </p>
    </div>
    <Button variant="outline" size="sm" class="h-8 text-[13px]" onclick={onclear}>
      {m.circle_chat_views_files_clear_filters()}
    </Button>
  </div>
{:else}
  <div
    class="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 px-6 py-16 text-center"
    data-files-empty=""
  >
    {#if links}
      <LinkIcon class="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
      <p class="max-w-xs text-pretty text-[13px] leading-5 text-muted-foreground">
        {m.circle_chat_views_files_links_empty()}
      </p>
    {:else}
      <FilesIcon class="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
      <p class="max-w-xs text-pretty text-[13px] leading-5 text-muted-foreground">
        {m.circle_chat_views_files_empty()}
      </p>
    {/if}
  </div>
{/if}
