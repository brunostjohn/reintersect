<script lang="ts">
  import type { PeopleDraft, PersonEntry } from "./peopleDraft.svelte";
  import type { PersonRowSuggestion } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui";
  import { Option } from "effect";
  import PersonIdentity from "./PersonIdentity.svelte";
  import PersonMenuButton from "./PersonMenuButton.svelte";
  import PersonRowLayout from "./PersonRowLayout.svelte";
  import { PERSON_MENU_ATTR } from "./personMenu.svelte";
  import { NOT_INVITED_LABEL, PERSON_STATUS_LABELS } from "./personStatus";
  import SuggestionActions from "./SuggestionActions.svelte";
  import SuggestionLine from "./SuggestionLine.svelte";

  interface Props {
    entry: PersonEntry;
    draft: PeopleDraft;
    suggestion?: PersonRowSuggestion;
    menuSlot?: boolean;
    menuOpen?: boolean;
    onMenu?: (anchor: HTMLElement) => void;
  }

  const { entry, draft, suggestion, menuSlot = false, menuOpen = false, onMenu }: Props = $props();

  const person = $derived(entry.person);
  const selected = $derived(draft.isSelected(person.id));
  const status = $derived(draft.statusOf(entry));
  const memberName = $derived(
    Option.match(draft.matches.memberOf(person.id), {
      onNone: () => "",
      onSome: ({ name }) => name,
    }),
  );
  const statusLabel = $derived(
    status === "willInvite" && !selected ? NOT_INVITED_LABEL : PERSON_STATUS_LABELS[status],
  );
  const selection = $derived(
    status === "alreadyHere"
      ? undefined
      : {
          id: `slack-person-${person.id}`,
          checked: selected,
          disabled: !entry.selectable,
          label: m.chat_import_person_invite({ name: person.displayName }),
          onToggle: () => draft.toggle(person.id),
        },
  );
  const menuAttributes = $derived(
    onMenu ? { [PERSON_MENU_ATTR]: person.id, "data-menu-open": menuOpen || undefined } : {},
  );
</script>

{#snippet detail()}
  {#if suggestion}
    <SuggestionLine member={suggestion.member} />
  {:else}
    <span class="truncate text-muted-foreground">
      {m.chat_import_people_on_reintersect_as({ name: memberName })}
    </span>
  {/if}
{/snippet}

<li
  {...menuAttributes}
  class={cn(
    "group/row [contain-intrinsic-size:auto_48px] [content-visibility:auto]",
    onMenu && "transition-colors duration-150 ease-out data-[menu-open]:bg-muted/40",
  )}
>
  <PersonRowLayout
    as="div"
    {person}
    {selection}
    class={cn(menuSlot && "pr-1.5 sm:pr-2")}
    statusClass={cn(suggestion && "hidden @md/people:block")}
  >
    {#snippet identity()}
      <PersonIdentity
        {person}
        email={entry.email}
        detail={suggestion || memberName ? detail : undefined}
      />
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
          label={m.chat_import_people_menu_label({ name: person.displayName })}
          {onMenu}
        />
      {:else if menuSlot}
        <span class="size-10 shrink-0 @md/people:size-7" aria-hidden="true"></span>
      {/if}
    {/snippet}
  </PersonRowLayout>
</li>
