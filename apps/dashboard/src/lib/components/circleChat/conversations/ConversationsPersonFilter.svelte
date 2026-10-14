<script module lang="ts">
  const MENU_KEYS = new Set(["Escape", "Tab"]);

  const ITEM_SELECTOR = '[role="menuitemradio"]';

  const PERSON_ITEM_SELECTOR = `${ITEM_SELECTOR}[data-conversations-person]`;
</script>

<script lang="ts">
  import CheckIcon from "@lucide/svelte/icons/check";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import Search from "@lucide/svelte/icons/search";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, DropdownContextMenu } from "@reintersect/ui";
  import AvatarWrapper from "$lib/components/ui/AvatarWrapper.svelte";
  import { useConversationPeopleSearch } from "./conversationPeopleSearch.svelte";

  interface Props {
    circleSlug: string;
    value: string | null;
    onchange: (value: string | null) => void;
  }

  const { circleSlug, value, onchange }: Props = $props();

  const ANY = "any";

  let query = $state("");
  let searchInput = $state<HTMLInputElement | null>(null);

  const people = useConversationPeopleSearch(() => ({ circleSlug, query, selectedId: value }));
  const selected = $derived(people.selected);
  const searching = $derived(people.searching);
  const shown = $derived(people.shown);

  const focusSearch = (event: Event) => {
    event.preventDefault();
    query = "";
    searchInput?.focus({ preventScroll: true });
  };

  const firstItem = (input: HTMLElement, selector: string) =>
    input.closest('[role="menu"]')?.querySelector<HTMLElement>(selector);

  const keepKeysFromMenu = (event: KeyboardEvent & { currentTarget: HTMLInputElement }) => {
    if (MENU_KEYS.has(event.key)) return;

    event.stopPropagation();

    if (event.key === "ArrowDown") {
      event.preventDefault();
      firstItem(event.currentTarget, ITEM_SELECTOR)?.focus();
    } else if (event.key === "Enter" && searching) {
      event.preventDefault();
      firstItem(event.currentTarget, PERSON_ITEM_SELECTOR)?.click();
    }
  };
</script>

<DropdownContextMenu.Root>
  <DropdownContextMenu.Area>
    <DropdownContextMenu.Button>
      {#snippet child({ props })}
        <Button
          {...props}
          variant="ghost"
          class={cn(
            "h-8 shrink-0 gap-1.5 rounded-md px-2.5 text-[13px] font-medium [@media(pointer:coarse)]:h-9",
            value === null
              ? "text-muted-foreground hover:text-foreground"
              : "bg-muted text-foreground hover:bg-muted",
          )}
          aria-label={m.circle_chat_views_conversations_person_menu()}
          data-conversations-person-filter=""
        >
          {#if selected}
            <AvatarWrapper
              sizes="16px"
              memberId={selected.memberId}
              user={selected.user}
              class="size-4"
            />
          {/if}
          <span class="max-w-[9rem] truncate">
            {selected?.name ?? m.circle_chat_views_conversations_person_filter()}
          </span>
          <ChevronDown class="size-3.5 text-muted-foreground" />
        </Button>
      {/snippet}
    </DropdownContextMenu.Button>
  </DropdownContextMenu.Area>

  <DropdownContextMenu.Content
    mobileAccessibleLabel={m.circle_chat_views_conversations_person_menu()}
    dropdownAlign="start"
    dropdownSideOffset={6}
    class="flex max-h-96 w-64 flex-col overflow-hidden p-0"
    onOpenAutoFocus={focusSearch}
  >
    <div class="flex shrink-0 items-center border-b border-border/60 px-2.5">
      <Search class="mr-2 size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
      <input
        bind:this={searchInput}
        bind:value={query}
        type="text"
        autocomplete="off"
        spellcheck="false"
        placeholder={m.circle_chat_views_conversations_person_search()}
        aria-label={m.circle_chat_views_conversations_person_search()}
        class="h-10 w-full bg-transparent text-base outline-none placeholder:text-muted-foreground md:text-[13px]"
        data-conversations-person-search=""
        onkeydown={keepKeysFromMenu}
      >
    </div>

    <div class="min-h-0 flex-1 overflow-y-auto p-1">
      <DropdownContextMenu.RadioGroup value={value ?? ANY}>
        {#if !searching}
          <DropdownContextMenu.RadioItem
            value={ANY}
            aria-label={m.circle_chat_views_conversations_person_any()}
            class="gap-2"
            onSelect={() => onchange(null)}
          >
            {#snippet children({ checked })}
              <span class="min-w-0 flex-1 truncate">
                {m.circle_chat_views_conversations_person_any()}
              </span>
              <CheckIcon class={cn("size-4 shrink-0", !checked && "text-transparent")} />
            {/snippet}
          </DropdownContextMenu.RadioItem>

          {#if shown.length > 0}
            <DropdownContextMenu.Separator />
          {/if}
        {/if}

        {#each shown as person (person.memberId)}
          <DropdownContextMenu.RadioItem
            value={person.memberId}
            aria-label={person.name}
            class="gap-2"
            data-conversations-person=""
            onSelect={() => onchange(person.memberId)}
          >
            {#snippet children({ checked })}
              <AvatarWrapper
                sizes="16px"
                memberId={person.memberId}
                user={person.user}
                class="size-4"
              />
              <span class="min-w-0 flex-1 truncate">{person.name}</span>
              <CheckIcon class={cn("size-4 shrink-0", !checked && "text-transparent")} />
            {/snippet}
          </DropdownContextMenu.RadioItem>
        {/each}
      </DropdownContextMenu.RadioGroup>

      {#if people.noMatches}
        <p class="px-2 py-3 text-center text-[13px] text-muted-foreground">
          {m.common_feedback_no_matches_for({ query: query.trim() })}
        </p>
      {/if}
    </div>
  </DropdownContextMenu.Content>
</DropdownContextMenu.Root>
