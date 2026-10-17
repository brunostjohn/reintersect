<script lang="ts">
  import type {
    PersonRowSelection,
    PersonRowSuggestion,
  } from "$lib/components/chatImport/people/types";
  import type { ChatImportPersonRow } from "$lib/components/chatImport/types";
  import type { DiscordPersonStatus } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import PersonMenuButton from "$lib/components/chatImport/people/PersonMenuButton.svelte";
  import PersonRowLayout from "$lib/components/chatImport/people/PersonRowLayout.svelte";
  import { PERSON_MENU_ATTR } from "$lib/components/chatImport/people/personMenu.svelte";
  import SuggestionActions from "$lib/components/chatImport/people/SuggestionActions.svelte";
  import SuggestionLine from "$lib/components/chatImport/people/SuggestionLine.svelte";
  import { DISCORD_PERSON_STATUS_LABELS } from "./discordPeopleCopy";

  interface Props {
    person: ChatImportPersonRow;
    status: DiscordPersonStatus;
    email: string;
    memberName?: string;
    editable?: boolean;
    selection?: PersonRowSelection;
    suggestion?: PersonRowSuggestion;
    menuOpen?: boolean;
    onMenu?: (anchor: HTMLElement) => void;
  }

  const {
    person,
    status,
    email,
    memberName = "",
    editable = false,
    selection,
    suggestion,
    menuOpen = false,
    onMenu,
  }: Props = $props();

  const statusLabel = $derived(DISCORD_PERSON_STATUS_LABELS[status]);
  const tone = $derived(status === "failed" ? "text-destructive" : "text-muted-foreground");
  const username = $derived(person.username ? `@${person.username}` : "");
  const detail = $derived(email || username);
  const secondLine = $derived(
    memberName ? m.chat_import_people_on_reintersect_as({ name: memberName }) : email,
  );
  const menuAttributes = $derived(
    onMenu ? { [PERSON_MENU_ATTR]: person.id, "data-menu-open": menuOpen || undefined } : {},
  );
</script>

<div
  {...menuAttributes}
  class={cn(
    "group/row h-full",
    editable &&
      "transition-colors duration-150 ease-out hover:bg-muted/40 focus-within:bg-muted/40 data-[menu-open]:bg-muted/40",
  )}
>
  <PersonRowLayout
    as="div"
    {person}
    {selection}
    selectionSlot={editable}
    class={cn(editable && "pr-1.5 sm:pr-2")}
    statusClass={cn("hidden @md/people:block", tone)}
  >
    {#snippet identity()}
      <span class="flex min-w-0 items-baseline gap-1.5">
        <span class="truncate font-medium text-foreground">{person.displayName}</span>
        {#if username}
          <span class="hidden min-w-0 truncate text-muted-foreground @md/people:inline">
            {username}
          </span>
        {/if}
      </span>
      {#if suggestion}
        <SuggestionLine member={suggestion.member} />
      {:else}
        <span class="flex min-w-0 gap-1 text-muted-foreground @md/people:hidden">
          {#if memberName}
            <span class="min-w-0 truncate">{secondLine}</span>
          {:else}
            <span class={cn("shrink-0", tone)}>{statusLabel}</span>
            {#if detail}
              <span class="shrink-0" aria-hidden="true">·</span>
              <span class="min-w-0 truncate">{detail}</span>
            {/if}
          {/if}
        </span>
        {#if secondLine}
          <span class="hidden truncate text-muted-foreground @md/people:block">{secondLine}</span>
        {/if}
      {/if}
    {/snippet}

    {#snippet status()}
      {#if suggestion}
        <SuggestionActions {suggestion} name={person.displayName} />
      {:else}
        {statusLabel}
      {/if}
    {/snippet}

    {#snippet trailing()}
      {#if onMenu}
        <PersonMenuButton
          label={m.chat_import_discord_people_menu_label({ name: person.displayName })}
          {onMenu}
        />
      {:else if editable}
        <span class="size-10 shrink-0 @md/people:size-7" aria-hidden="true"></span>
      {/if}
    {/snippet}
  </PersonRowLayout>
</div>
