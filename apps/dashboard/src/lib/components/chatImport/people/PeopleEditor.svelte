<script lang="ts">
  import type { PeopleDraft, PersonEntry } from "./peopleDraft.svelte";
  import { m } from "@reintersect/copy/messages";
  import { DropdownContextMenu, useIsPhone } from "@reintersect/ui";
  import { Option } from "effect";
  import PeopleVirtualList from "$lib/components/chatImport/discord/people/PeopleVirtualList.svelte";
  import MatchMenuItems from "./MatchMenuItems.svelte";
  import PeopleToolbar from "./PeopleToolbar.svelte";
  import PersonRow from "./PersonRow.svelte";
  import { peopleFilters } from "./peopleCopy";
  import { PersonMenu } from "./personMenu.svelte";
  import SuggestionsBar from "./SuggestionsBar.svelte";
  import { SuggestionReview } from "./suggestionReview";

  interface Props {
    draft: PeopleDraft;
  }

  const { draft }: Props = $props();

  const isPhone = useIsPhone();
  const menu = new PersonMenu();
  const suggestions = new SuggestionReview(() => draft);

  const menuEntry = $derived(
    menu.personId === null ? undefined : Option.getOrUndefined(draft.entryOf(menu.personId)),
  );
  const menuLabel = $derived(
    m.chat_import_people_menu_label({ name: menuEntry?.person.displayName ?? "" }),
  );
  const menuMatched = $derived(
    menuEntry !== undefined && draft.matches.isMatched(menuEntry.person.id),
  );
  const menuSuggestion = $derived(
    menuEntry === undefined
      ? undefined
      : Option.getOrUndefined(draft.matches.pendingFor(menuEntry.person.id)),
  );

  const filters = $derived(peopleFilters(draft.matches.suggestedCount));
  const pendingCount = $derived(draft.matches.pending.length);
  const menuSlot = $derived(draft.matches.suggestedCount > 0 || draft.matches.pairs.length > 0);

  const hasMenu = ({ person }: PersonEntry) =>
    draft.matches.isMatched(person.id) || Option.isSome(draft.matches.pendingFor(person.id));

  const acceptFromMenu = () => {
    if (menuEntry) draft.matches.accept(menuEntry.person.id);
  };

  const rejectFromMenu = () => {
    if (menuEntry) suggestions.rejectNow(menuEntry.person.id);
  };

  const returnMenuFocus = (event: Event) => {
    event.preventDefault();
    menu.restoreFocus();
  };
</script>

{#snippet menuItems()}
  <MatchMenuItems
    matched={menuMatched}
    suggestion={menuSuggestion}
    onAccept={acceptFromMenu}
    onReject={rejectFromMenu}
  />
{/snippet}

<div class="flex flex-col gap-3">
  {#if pendingCount > 0}
    <SuggestionsBar
      count={pendingCount}
      reviewing={draft.filter === "suggested"}
      onReview={suggestions.review}
      onAcceptAll={suggestions.acceptAll}
    />
  {/if}

  <div class="overflow-hidden rounded-xl border border-border/70" {@attach suggestions.box}>
    <PeopleToolbar {draft} {filters} />

    {#if draft.visible.length > 0}
      <DropdownContextMenu.Root
        bind:dropdownOpen={() => menu.dropdownOpen, menu.setDropdownOpen}
        bind:contextMenuOpen={() => menu.contextOpen, menu.setContextOpen}
      >
        <DropdownContextMenu.Area disabled={isPhone.current} shouldOpen={menu.aimAt}>
          <PeopleVirtualList
            rows={draft.visible}
            keyOf={(entry) => entry.person.id}
            label={m.chat_import_people_list_label()}
            scroller={menu.keys}
          >
            {#snippet row(entry)}
              <PersonRow
                {entry}
                {draft}
                suggestion={suggestions.rowSuggestion(entry.person.id)}
                {menuSlot}
                menuOpen={menu.shows(entry.person.id)}
                onMenu={hasMenu(entry)
                  ? (anchor) => menu.show({ personId: entry.person.id, anchor })
                  : undefined}
              />
            {/snippet}
          </PeopleVirtualList>
        </DropdownContextMenu.Area>

        <DropdownContextMenu.Content
          mobileAccessibleLabel={menuLabel}
          class="min-w-48"
          dropdownCustomAnchor={menu.anchor}
          dropdownAlign="end"
          dropdownSideOffset={4}
          dropdownOnInteractOutside={menu.dismissedBy}
          onCloseAutoFocus={returnMenuFocus}
        >
          {#snippet child({ wrapperProps, props })}
            <div {...wrapperProps}>
              <div {...props} role="menu" aria-label={menuLabel}>{@render menuItems()}</div>
            </div>
          {/snippet}

          {@render menuItems()}
        </DropdownContextMenu.Content>
      </DropdownContextMenu.Root>
    {:else}
      <p class="px-4 py-6 text-center text-[13px] text-muted-foreground">
        {m.chat_import_people_no_matches()}
      </p>
    {/if}
  </div>
</div>
