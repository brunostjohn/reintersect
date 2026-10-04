<script lang="ts">
  import type { HashSet } from "effect";
  import type { Attachment } from "svelte/attachments";
  import type { MemberMatch } from "$lib/components/chatImport/people/types";
  import type { MemberPickerOption, MemberPickerTarget } from "./types";
  import Search from "@lucide/svelte/icons/search";
  import X from "@lucide/svelte/icons/x";
  import { m } from "@reintersect/copy/messages";
  import {
    Button,
    FacehashAvatar,
    Input,
    IsPhone,
    ResponsiveDialog,
    Shimmer,
  } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { watch } from "runed";
  import { useZeroQuery } from "$lib/components/zero";
  import { memberPickerOptions, searchMemberOptions } from "./memberPicker";
  import PeopleVirtualList from "./PeopleVirtualList.svelte";

  interface Props {
    target: MemberPickerTarget | undefined;
    excludedMemberIds: HashSet.HashSet<string>;
    onPick: (member: MemberMatch) => void;
    onClose: () => void;
  }

  const { target, excludedMemberIds, onPick, onClose }: Props = $props();

  const isPhone = new IsPhone();

  let search = $state("");
  let searchInput = $state<HTMLInputElement | null>(null);
  let lastTarget = $state.raw<MemberPickerTarget>();

  const open = $derived(target !== undefined);
  const shown = $derived(target ?? lastTarget);

  const membersQuery = useZeroQuery(
    () => (shown === undefined ? undefined : queries.orgs.orgMembers({ search: undefined })),
    { ttl: "1m" },
  );

  const candidates = $derived(memberPickerOptions(membersQuery.current ?? [], excludedMemberIds));
  const matches = $derived(searchMemberOptions(candidates, search));
  const query = $derived(search.trim());
  const loadFailed = $derived(membersQuery.error !== undefined);

  const focusOnOpen: Attachment<HTMLInputElement> = (input) => {
    input.focus();
  };

  watch(
    () => open,
    (opened) => {
      if (!opened || target === undefined) return;

      search = "";
      lastTarget = target;
    },
  );

  const pick = ({ id, name }: MemberPickerOption) => onPick({ memberId: id, name });

  const clearSearch = () => {
    search = "";
    searchInput?.focus();
  };

  const submit = (event: SubmitEvent) => {
    event.preventDefault();

    const [only] = matches;
    if (matches.length === 1 && only) pick(only);
  };

  const setOpen = (next: boolean) => {
    if (!next) onClose();
  };
</script>

{#snippet memberRow(option: MemberPickerOption)}
  <button
    type="button"
    class="flex h-full w-full items-center gap-3 px-5 text-left text-[13px] transition-colors duration-150 ease-out hover:bg-muted/40 focus-visible:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
    onclick={() => pick(option)}
  >
    <FacehashAvatar
      id={option.id}
      name={option.name}
      imageUrl={option.imageUrl}
      class="size-7 shrink-0 rounded-full"
    />
    <span class="flex min-w-0 flex-1 flex-col leading-4">
      <span class="truncate font-medium text-foreground">{option.name}</span>
      <span class="truncate text-muted-foreground">{option.email}</span>
    </span>
  </button>
{/snippet}

<ResponsiveDialog.Root {open} onOpenChange={setOpen} drawerRepositionInputs={false}>
  <ResponsiveDialog.Content
    class="gap-0 p-0 sm:max-w-md sm:rounded-xl"
    dialogOnOpenAutoFocus={(event) => event.preventDefault()}
    dialogOnCloseAutoFocus={(event) => event.preventDefault()}
  >
    <ResponsiveDialog.Header class="space-y-1.5 p-5 pb-4 text-left" dialogClass="pr-12">
      <ResponsiveDialog.Title class="text-base">
        {m.chat_import_discord_people_picker_title({ name: shown?.name ?? "" })}
      </ResponsiveDialog.Title>
      <ResponsiveDialog.Description class="text-pretty text-sm">
        {m.chat_import_discord_people_picker_description()}
      </ResponsiveDialog.Description>
    </ResponsiveDialog.Header>

    <form class="relative px-5 pb-4" onsubmit={submit}>
      <Search
        class="pointer-events-none absolute left-8 top-5 size-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden="true"
      />
      <Input
        type="search"
        bind:ref={searchInput}
        bind:value={search}
        autocomplete="off"
        spellcheck="false"
        placeholder={m.chat_import_discord_people_picker_search()}
        aria-label={m.chat_import_discord_people_picker_search()}
        class="px-9 [&::-webkit-search-cancel-button]:appearance-none"
        disabled={loadFailed}
        {@attach focusOnOpen}
      />
      {#if search.length > 0 && !loadFailed}
        <button
          type="button"
          class="absolute right-6 top-5 inline-flex size-7 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-label={m.chat_import_search_clear()}
          onclick={clearSearch}
        >
          <X class="size-3.5" aria-hidden="true" />
        </button>
      {/if}
    </form>

    <div class="border-t border-border/70 md:border-b">
      {#if loadFailed}
        <div class="flex flex-col items-start gap-3 px-5 py-6">
          <p class="text-pretty text-[13px] text-muted-foreground" role="alert">
            {m.chat_import_discord_people_picker_load_failed()}
          </p>
          <Button size="sm" variant="outline" onclick={() => membersQuery.refetch()}>
            {m.common_actions_try_again()}
          </Button>
        </div>
      {:else if membersQuery.loading}
        <div class="px-5 py-6" role="status">
          <Shimmer as="span" class="text-[13px] text-muted-foreground">
            {m.chat_import_discord_people_picker_loading()}
          </Shimmer>
        </div>
      {:else if candidates.length === 0}
        <p class="px-5 py-6 text-pretty text-[13px] text-muted-foreground">
          {m.chat_import_discord_people_picker_nobody_left()}
        </p>
      {:else if matches.length === 0}
        <div class="flex flex-col items-center gap-2 px-5 py-6 text-center text-[13px]">
          <p class="text-muted-foreground">{m.common_feedback_no_matches_for({ query })}</p>
          <button
            type="button"
            class="rounded-md px-2 py-1 font-medium text-foreground underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            onclick={clearSearch}
          >
            {m.chat_import_search_clear()}
          </button>
        </div>
      {:else}
        <PeopleVirtualList
          rows={matches}
          keyOf={(option) => option.id}
          label={m.chat_import_discord_people_picker_list_label()}
          row={memberRow}
          class="max-h-[min(50vh,22rem)]"
        />
      {/if}
    </div>

    {#if isPhone.current}
      <div class="pb-[env(safe-area-inset-bottom)]" aria-hidden="true"></div>
    {:else}
      <ResponsiveDialog.Footer class="items-center gap-2 p-5 pt-4">
        <Button variant="ghost" onclick={onClose}>{m.common_actions_cancel()}</Button>
      </ResponsiveDialog.Footer>
    {/if}
  </ResponsiveDialog.Content>
</ResponsiveDialog.Root>
