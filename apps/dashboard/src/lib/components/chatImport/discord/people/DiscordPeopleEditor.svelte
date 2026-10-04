<script lang="ts">
  import type { MemberMatch } from "$lib/components/chatImport/people/types";
  import type { DiscordPeopleDraft } from "./discordPeopleDraft.svelte";
  import type { DiscordPersonEntry } from "./types";
  import Mail from "@lucide/svelte/icons/mail";
  import MailX from "@lucide/svelte/icons/mail-x";
  import Pencil from "@lucide/svelte/icons/pencil";
  import UserRoundCheck from "@lucide/svelte/icons/user-round-check";
  import { m } from "@reintersect/copy/messages";
  import { DropdownContextMenu, useIsPhone } from "@reintersect/ui";
  import { Option } from "effect";
  import MatchMenuItems from "$lib/components/chatImport/people/MatchMenuItems.svelte";
  import PeopleToolbar from "$lib/components/chatImport/people/PeopleToolbar.svelte";
  import { PersonMenu } from "$lib/components/chatImport/people/personMenu.svelte";
  import SuggestionsBar from "$lib/components/chatImport/people/SuggestionsBar.svelte";
  import { SuggestionReview } from "$lib/components/chatImport/people/suggestionReview";
  import DiscordPersonRow from "./DiscordPersonRow.svelte";
  import { DISCORD_PEOPLE_FILTER_LABELS, discordPeopleFilters } from "./discordPeopleCopy";
  import MemberPickerDialog from "./MemberPickerDialog.svelte";
  import PeopleVirtualList from "./PeopleVirtualList.svelte";
  import PersonEmailDialog from "./PersonEmailDialog.svelte";

  interface Props {
    draft: DiscordPeopleDraft;
  }

  const { draft }: Props = $props();

  const isPhone = useIsPhone();
  const menu = new PersonMenu();
  const suggestions = new SuggestionReview(() => draft);

  let editingId = $state<string | null>(null);
  let pickingId = $state<string | null>(null);

  const menuEntry = $derived(
    menu.personId === null ? undefined : Option.getOrUndefined(draft.entryOf(menu.personId)),
  );
  const menuName = $derived(menuEntry?.person.displayName ?? "");
  const menuEmail = $derived(menuEntry ? draft.emailOf(menuEntry.person.id) : "");
  const menuMatched = $derived(
    menuEntry !== undefined && draft.matches.isMatched(menuEntry.person.id),
  );
  const menuSuggestion = $derived(
    menuEntry === undefined
      ? undefined
      : Option.getOrUndefined(draft.matches.pendingFor(menuEntry.person.id)),
  );
  const menuLabel = $derived(m.chat_import_discord_people_menu_label({ name: menuName }));
  const editingEntry = $derived(
    editingId === null ? undefined : Option.getOrUndefined(draft.entryOf(editingId)),
  );
  const emailTarget = $derived(
    editingEntry
      ? { name: editingEntry.person.displayName, email: draft.emailOf(editingEntry.person.id) }
      : undefined,
  );
  const pickingEntry = $derived(
    pickingId === null ? undefined : Option.getOrUndefined(draft.entryOf(pickingId)),
  );
  const pickTarget = $derived(pickingEntry ? { name: pickingEntry.person.displayName } : undefined);

  const filters = $derived(
    discordPeopleFilters({
      recent: draft.recentCount,
      others: draft.othersCount,
      suggested: draft.matches.suggestedCount,
    }),
  );
  const pendingCount = $derived(draft.matches.pending.length);

  const selectionOf = (entry: DiscordPersonEntry) =>
    entry.here || draft.matches.isMatched(entry.person.id)
      ? undefined
      : {
          id: `discord-person-${entry.person.id}`,
          checked: draft.isSelected(entry.person.id),
          disabled: !entry.selectable,
          label: m.chat_import_discord_people_pick({ name: entry.person.displayName }),
          onToggle: () => draft.toggle(entry.person.id),
        };

  const acceptFromMenu = () => {
    if (menuEntry) draft.matches.accept(menuEntry.person.id);
  };

  const rejectFromMenu = () => {
    if (menuEntry) suggestions.rejectNow(menuEntry.person.id);
  };

  const editEmail = () => {
    if (menuEntry) editingId = menuEntry.person.id;
  };

  const removeEmail = () => {
    if (menuEntry) draft.removeEmail(menuEntry.person.id);
  };

  const saveEmail = (email: string) => {
    if (editingId !== null) draft.setEmail(editingId, email);
    closeEmail();
  };

  const closeEmail = () => {
    editingId = null;
    menu.restoreFocus();
  };

  const pickMember = () => {
    if (menuEntry) pickingId = menuEntry.person.id;
  };

  const choose = (member: MemberMatch) => {
    if (pickingId !== null) draft.matches.match(pickingId, member);
    closePicker();
  };

  const closePicker = () => {
    pickingId = null;
    menu.restoreFocus();
  };

  const returnMenuFocus = (event: Event) => {
    event.preventDefault();
    if (editingId === null && pickingId === null) menu.restoreFocus();
  };
</script>

{#snippet menuItems()}
  <MatchMenuItems
    matched={menuMatched}
    suggestion={menuSuggestion}
    onAccept={acceptFromMenu}
    onReject={rejectFromMenu}
  />

  {#if !menuMatched && menuEntry?.selectable}
    {#if menuSuggestion}
      <DropdownContextMenu.Separator />
    {/if}

    <DropdownContextMenu.Item onSelect={pickMember} deferSelectUntilClosed>
      <UserRoundCheck class="mr-2" aria-hidden="true" />
      <span>{m.chat_import_discord_people_already_on_reintersect()}</span>
    </DropdownContextMenu.Item>

    <DropdownContextMenu.Item onSelect={editEmail} deferSelectUntilClosed>
      {#if menuEmail}
        <Pencil class="mr-2" aria-hidden="true" />
        <span>{m.chat_import_discord_people_change_email()}</span>
      {:else}
        <Mail class="mr-2" aria-hidden="true" />
        <span>{m.chat_import_discord_people_add_email()}</span>
      {/if}
    </DropdownContextMenu.Item>

    {#if menuEmail}
      <DropdownContextMenu.Item onSelect={removeEmail}>
        <MailX class="mr-2" aria-hidden="true" />
        <span>{m.chat_import_discord_people_remove_email()}</span>
      </DropdownContextMenu.Item>
    {/if}
  {/if}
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
    <PeopleToolbar {draft} {filters} selectAllLabel={m.chat_import_discord_people_select_all()} />

    {#if draft.visible.length > 0}
      <DropdownContextMenu.Root
        bind:dropdownOpen={() => menu.dropdownOpen, menu.setDropdownOpen}
        bind:contextMenuOpen={() => menu.contextOpen, menu.setContextOpen}
      >
        <DropdownContextMenu.Area disabled={isPhone.current} shouldOpen={menu.aimAt}>
          <PeopleVirtualList
            rows={draft.visible}
            keyOf={(entry) => entry.person.id}
            label={m.chat_import_discord_people_list_label()}
            scroller={menu.keys}
          >
            {#snippet row(entry)}
              {@const suggestion = suggestions.rowSuggestion(entry.person.id)}
              <DiscordPersonRow
                person={entry.person}
                status={draft.statusOf(entry)}
                email={draft.matches.isMatched(entry.person.id)
                  ? ""
                  : draft.emailOf(entry.person.id)}
                memberName={draft.memberNameOf(entry)}
                editable
                selection={selectionOf(entry)}
                {suggestion}
                menuOpen={menu.shows(entry.person.id)}
                onMenu={entry.selectable || suggestion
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
    {:else if draft.search.trim().length > 0}
      <div class="flex flex-col items-center gap-2 px-4 py-6 text-center text-[13px]">
        <p class="text-muted-foreground">
          {m.common_feedback_no_matches_for({ query: draft.search.trim() })}
        </p>
        {#if draft.elsewhereCount > 0}
          <button
            type="button"
            class="rounded-md px-2 py-1 font-medium text-foreground underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            onclick={() => draft.setFilter(draft.otherFilter)}
          >
            {m.chat_import_discord_people_matches_elsewhere({
              count: draft.elsewhereCount,
              filter: DISCORD_PEOPLE_FILTER_LABELS[draft.otherFilter],
            })}
          </button>
        {:else}
          <button
            type="button"
            class="rounded-md px-2 py-1 font-medium text-foreground underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            onclick={() => (draft.search = "")}
          >
            {m.chat_import_search_clear()}
          </button>
        {/if}
      </div>
    {/if}
  </div>
</div>

<PersonEmailDialog target={emailTarget} onSave={saveEmail} onClose={closeEmail} />

<MemberPickerDialog
  target={pickTarget}
  excludedMemberIds={draft.matches.takenMemberIds}
  onPick={choose}
  onClose={closePicker}
/>
