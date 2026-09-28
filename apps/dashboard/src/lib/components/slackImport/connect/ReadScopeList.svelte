<script lang="ts">
  import type { ReadScopeKey } from "$lib/components/slackImport/copy";
  import Bookmark from "@lucide/svelte/icons/bookmark";
  import Hash from "@lucide/svelte/icons/hash";
  import MessageSquare from "@lucide/svelte/icons/message-square";
  import SmilePlus from "@lucide/svelte/icons/smile-plus";
  import UsersRound from "@lucide/svelte/icons/users-round";
  import { cn } from "@reintersect/ui";
  import { READ_SCOPE_HEADING, READ_SCOPE_ITEMS } from "$lib/components/slackImport/copy";

  interface Props {
    class?: string;
  }

  const { class: className }: Props = $props();

  const ICONS = {
    channels: Hash,
    people: UsersRound,
    emoji: SmilePlus,
    bookmarks: Bookmark,
    messages: MessageSquare,
  } satisfies Record<ReadScopeKey, typeof Hash>;
</script>

<section
  class={cn("overflow-hidden rounded-xl border border-border/70", className)}
  aria-labelledby="slack-read-scope-heading"
>
  <h2
    id="slack-read-scope-heading"
    class="px-4 pt-3.5 text-xs font-medium text-muted-foreground sm:px-5"
  >
    {READ_SCOPE_HEADING}
  </h2>

  <ul class="flex flex-col gap-3 px-4 pb-4 pt-3 sm:px-5">
    {#each READ_SCOPE_ITEMS as item (item.key)}
      {@const Icon = ICONS[item.key]}
      <li class="flex items-start gap-3">
        <span
          class="mt-px flex size-6 shrink-0 items-center justify-center rounded-md bg-muted/70 text-foreground"
          aria-hidden="true"
        >
          <Icon class="size-3.5" />
        </span>
        <span class="flex min-w-0 flex-col">
          <span class="text-[13px] font-medium leading-5">{item.label}</span>
          <span class="text-[13px] leading-5 text-muted-foreground">{item.detail}</span>
        </span>
      </li>
    {/each}
  </ul>
</section>
