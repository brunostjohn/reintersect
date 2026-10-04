<script lang="ts">
  import type { Snippet } from "svelte";
  import type { ChatImportPersonRow } from "$lib/components/chatImport/types";
  import { m } from "@reintersect/copy/messages";
  import { Badge } from "@reintersect/ui";

  interface Props {
    person: ChatImportPersonRow;
    email: string;
    detail?: Snippet;
  }

  const { person, email, detail }: Props = $props();

  const secondary = $derived(email || person.title || person.realName);
</script>

<span class="flex min-w-0 items-center gap-1.5">
  <span class="truncate font-medium text-foreground">{person.displayName}</span>
  {#if person.isAdmin}
    <Badge
      variant="outline"
      class="h-4 shrink-0 px-1.5 text-[11px] font-normal text-muted-foreground"
    >
      {m.common_labels_admin()}
    </Badge>
  {/if}
  {#if person.isGuest}
    <Badge
      variant="outline"
      class="h-4 shrink-0 px-1.5 text-[11px] font-normal text-muted-foreground"
    >
      {m.chat_import_person_guest()}
    </Badge>
  {/if}
</span>
{#if detail}
  {@render detail()}
{:else if secondary && secondary !== person.displayName}
  <span class="truncate text-muted-foreground">{secondary}</span>
{/if}
