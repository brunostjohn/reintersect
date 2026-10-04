<script lang="ts">
  import type { ChatImportActions } from "$lib/components/chatImport/chatImportActions.svelte";
  import type { ChatImportPersonRow } from "$lib/components/chatImport/types";
  import Search from "@lucide/svelte/icons/search";
  import X from "@lucide/svelte/icons/x";
  import { m } from "@reintersect/copy/messages";
  import { Button, Input, ResponsiveDialog, Skeleton } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { Array } from "effect";
  import { SvelteSet } from "svelte/reactivity";
  import { matchesPersonSearch } from "$lib/components/chatImport/discord/people/discordPeople";
  import PeopleVirtualList from "$lib/components/chatImport/discord/people/PeopleVirtualList.svelte";
  import PersonRowLayout from "$lib/components/chatImport/people/PersonRowLayout.svelte";
  import { personEmail } from "$lib/components/chatImport/people/personStatus";
  import { useZeroQuery } from "$lib/components/zero";
  import { waitingPeople } from "./joinLink";

  interface Props {
    open?: boolean;
    importId: string;
    serverName: string;
    actions: ChatImportActions;
  }

  let { open = $bindable(false), importId, serverName, actions }: Props = $props();

  const id = $props.id();

  const SKELETON_ROWS = Array.makeBy(4, (row) => row);

  let search = $state("");
  let searchInput = $state<HTMLInputElement | null>(null);
  const selected = new SvelteSet<string>();

  const peopleQuery = useZeroQuery(() =>
    open ? queries.chatImports.people({ importId }) : undefined,
  );
  const candidates = $derived(waitingPeople(peopleQuery.current ?? []));
  const needle = $derived(search.trim().toLowerCase());
  const visible = $derived(
    Array.filter(candidates, (person) =>
      matchesPersonSearch({ person, email: personEmail(person), needle }),
    ),
  );
  const submitLabel = $derived(
    selected.size > 0
      ? m.settings_imports_add_people_submit({ count: selected.size })
      : m.settings_imports_join_add_people(),
  );

  const setOpen = (next: boolean) => {
    open = next;
    if (next) return;

    search = "";
    selected.clear();
  };

  const clearSearch = () => {
    search = "";
    searchInput?.focus();
  };

  const toggle = (personId: string) => {
    if (selected.has(personId)) {
      selected.delete(personId);
      return;
    }

    selected.add(personId);
  };

  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    if (selected.size === 0) return;

    actions.allowDiscordPeople({ importId, personIds: Array.fromIterable(selected) });
    setOpen(false);
  };
</script>

{#snippet personRow(person: ChatImportPersonRow)}
  <PersonRowLayout
    as="div"
    {person}
    selection={{
      id: `${id}-${person.id}`,
      checked: selected.has(person.id),
      disabled: false,
      label: m.settings_imports_add_people_pick({ name: person.displayName }),
      onToggle: () => toggle(person.id),
    }}
    class="px-5 sm:px-5"
    statusClass="max-w-[45%] truncate"
  >
    {#snippet identity()}
      <span class="truncate font-medium text-foreground">{person.displayName}</span>
    {/snippet}

    {#snippet status()}
      {person.username ? `@${person.username}` : ""}
    {/snippet}
  </PersonRowLayout>
{/snippet}

{#snippet notice(text: string)}
  <p class="text-pretty px-5 py-6 text-center text-[13px] text-muted-foreground">{text}</p>
{/snippet}

<ResponsiveDialog.Root {open} onOpenChange={setOpen} drawerRepositionInputs={false}>
  <ResponsiveDialog.Content class="gap-0 p-0 sm:max-w-md sm:rounded-xl">
    <form class="flex min-h-0 flex-col" onsubmit={submit}>
      <ResponsiveDialog.Header class="space-y-1.5 p-5 pb-4 text-left" dialogClass="pr-12">
        <ResponsiveDialog.Title class="text-base">
          {m.settings_imports_add_people_title({ server: serverName })}
        </ResponsiveDialog.Title>
        <ResponsiveDialog.Description class="text-pretty text-sm">
          {m.settings_imports_add_people_description()}
        </ResponsiveDialog.Description>
      </ResponsiveDialog.Header>

      <div class="px-5 pb-3">
        <div class="relative">
          <Search
            class="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            id="{id}-search"
            type="search"
            bind:ref={searchInput}
            bind:value={search}
            placeholder={m.settings_imports_add_people_search()}
            aria-label={m.settings_imports_add_people_search()}
            autocomplete="off"
            spellcheck="false"
            class="px-9 [&::-webkit-search-cancel-button]:appearance-none"
          />
          {#if search.length > 0}
            <button
              type="button"
              class="absolute right-1 top-1/2 inline-flex size-7 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              aria-label={m.chat_import_search_clear()}
              onclick={clearSearch}
            >
              <X class="size-3.5" aria-hidden="true" />
            </button>
          {/if}
        </div>
      </div>

      <div class="border-y border-border/70" aria-busy={peopleQuery.loading}>
        {#if peopleQuery.error}
          <div class="flex flex-col items-center gap-3 px-5 py-6 text-center">
            <p class="text-pretty text-[13px] text-muted-foreground" role="alert">
              {m.settings_imports_add_people_error({ server: serverName })}
            </p>
            <Button type="button" size="sm" variant="outline" onclick={() => peopleQuery.refetch()}>
              {m.common_actions_try_again()}
            </Button>
          </div>
        {:else if peopleQuery.loading}
          <div class="flex flex-col">
            {#each SKELETON_ROWS as row (row)}
              <div class="flex h-12 items-center gap-3 px-5">
                <Skeleton class="size-4 rounded-[4px]" />
                <Skeleton class="size-7 rounded-full" />
                <Skeleton class="h-3 w-40 rounded-md" />
              </div>
            {/each}
          </div>
        {:else if candidates.length === 0 && peopleQuery.complete}
          {@render notice(m.settings_imports_add_people_everyone({ server: serverName }))}
        {:else if visible.length === 0 && needle.length > 0}
          {@render notice(m.settings_imports_add_people_no_match({ query: search.trim() }))}
        {:else}
          <PeopleVirtualList
            rows={visible}
            keyOf={(person) => person.id}
            label={m.settings_imports_add_people_list_label()}
            row={personRow}
          />
        {/if}
      </div>

      <ResponsiveDialog.Footer
        class="gap-2 p-5 pt-4 sm:items-center"
        drawerClass="flex-col-reverse pb-[max(1.25rem,env(safe-area-inset-bottom))]"
      >
        <Button type="button" variant="ghost" onclick={() => setOpen(false)}>
          {m.common_actions_cancel()}
        </Button>
        <Button
          type="submit"
          class="min-h-11 bg-brand-600 text-white hover:bg-brand-700 disabled:bg-brand-600/60 disabled:text-white/80 sm:min-h-10"
          disabled={selected.size === 0}
        >
          {submitLabel}
        </Button>
      </ResponsiveDialog.Footer>
    </form>
  </ResponsiveDialog.Content>
</ResponsiveDialog.Root>
