<script module lang="ts">
  const SEARCH_DEBOUNCE_MS = 250;

  const LIST_TTL = "1m";
</script>

<script lang="ts">
  import type { WorkspaceMemberPageRow } from "@reintersect/zero";
  import type { Attachment } from "svelte/attachments";
  import type { MemberMatch } from "$lib/components/chatImport/people/types";
  import type { ZeroVirtualListController } from "$lib/components/zero";
  import type { MemberPickerTarget } from "./types";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import Search from "@lucide/svelte/icons/search";
  import X from "@lucide/svelte/icons/x";
  import { m } from "@reintersect/copy/messages";
  import {
    Button,
    cn,
    FacehashAvatar,
    Input,
    IsPhone,
    ResponsiveDialog,
    Shimmer,
  } from "@reintersect/ui";
  import {
    getWorkspaceMembersPageQuery,
    queries,
    WORKSPACE_MEMBERS_PAGE_SIZE,
  } from "@reintersect/zero";
  import { SEARCH_TERM_MAX_LENGTH } from "@reintersect/zero/helpers";
  import { HashSet } from "effect";
  import { Debounced, watch } from "runed";
  import { ZeroVirtualList } from "$lib/components/zero";
  import { PERSON_ROW_HEIGHT } from "./discordPeople";

  interface Props {
    target: MemberPickerTarget | undefined;
    excludedMemberIds: HashSet.HashSet<string>;
    onPick: (member: MemberMatch) => void;
    onClose: () => void;
  }

  interface CreatedAtStartRow {
    readonly id: string;
    readonly createdAt: number;
  }

  const { target, excludedMemberIds, onPick, onClose }: Props = $props();

  const isPhone = new IsPhone();

  let search = $state("");
  let searchInput = $state<HTMLInputElement | null>(null);
  let scroller = $state<HTMLDivElement | null>(null);
  let lastTarget = $state.raw<MemberPickerTarget>();
  let retryEpoch = $state(0);
  let controller =
    $state.raw<ZeroVirtualListController<WorkspaceMemberPageRow, CreatedAtStartRow>>();

  const searchTerm = new Debounced(
    () => search.trim().slice(0, SEARCH_TERM_MAX_LENGTH),
    SEARCH_DEBOUNCE_MS,
  );

  const isPickable = (member: WorkspaceMemberPageRow) =>
    member.user !== undefined && !HashSet.has(excludedMemberIds, member.id);

  const open = $derived(target !== undefined);
  const shown = $derived(target ?? lastTarget);
  const term = $derived(searchTerm.current);
  const loadedRows = $derived(controller?.loadedRows ?? []);
  const loadFailed = $derived(controller?.error !== undefined);
  const fullyLoaded = $derived(controller?.complete === true);
  const pickable = $derived(loadedRows.filter(isPickable));
  const nobodyLeft = $derived(
    term === "" && fullyLoaded && loadedRows.length > 0 && pickable.length === 0,
  );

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

  const pick = (member: WorkspaceMemberPageRow) => {
    if (!(member.user && isPickable(member))) return;

    onPick({ memberId: member.id, name: member.user.name });
  };

  const clearSearch = () => {
    search = "";
    searchInput?.focus();
  };

  const submit = (event: SubmitEvent) => {
    event.preventDefault();

    const [only] = pickable;
    if (fullyLoaded && term === search.trim() && pickable.length === 1 && only) pick(only);
  };

  const setOpen = (next: boolean) => {
    if (!next) onClose();
  };
</script>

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
      {#if nobodyLeft}
        <p class="px-5 py-6 text-pretty text-[13px] text-muted-foreground">
          {m.chat_import_discord_people_picker_nobody_left()}
        </p>
      {/if}
      {#if shown !== undefined}
        <div
          bind:this={scroller}
          class={[
            "@container/people max-h-[min(50vh,22rem)] overflow-y-auto overscroll-contain",
            nobodyLeft && "hidden",
          ]}
        >
          <!-- biome-ignore lint/a11y/useAriaPropsSupportedByRole: the label applies once loaded rows make this a list -->
          <div
            role={loadedRows.length > 0 ? "list" : undefined}
            aria-label={loadedRows.length > 0
              ? m.chat_import_discord_people_picker_list_label()
              : undefined}
            class="w-full"
          >
            <ZeroVirtualList
              bind:controller
              getScrollElement={() => scroller}
              listContextParams={{ term, retryEpoch }}
              getSingleQuery={({ id }) => ({
                query: queries.orgs.memberRow({ id, search: term || undefined }),
                options: { ttl: LIST_TTL },
              })}
              toStartRow={({ id, createdAt }) => ({ id, createdAt })}
              getPageQuery={({ limit, start, dir }) => ({
                query: getWorkspaceMembersPageQuery({
                  search: term || undefined,
                  dir,
                  limit,
                  start,
                }),
                options: { ttl: LIST_TTL },
              })}
              getRowKey={({ id }) => id}
              pageSize={WORKSPACE_MEMBERS_PAGE_SIZE}
              itemSize={PERSON_ROW_HEIGHT + 1}
            >
              {#snippet children(member, _index, previousMember)}
                {@render memberRow(member, previousMember !== undefined)}
              {/snippet}

              {#snippet listSkeleton()}
                <div class="px-5 py-6" role="status">
                  <Shimmer as="span" class="text-[13px] text-muted-foreground">
                    {m.chat_import_discord_people_picker_loading()}
                  </Shimmer>
                </div>
              {/snippet}

              {#snippet edgeIndicator()}
                <LoaderCircle class="size-4 animate-spin text-muted-foreground" />
              {/snippet}

              {#snippet error()}
                <div class="flex flex-col items-start gap-3 px-5 py-6">
                  <p class="text-pretty text-[13px] text-muted-foreground" role="alert">
                    {m.chat_import_discord_people_picker_load_failed()}
                  </p>
                  <Button size="sm" variant="outline" onclick={() => (retryEpoch += 1)}>
                    {m.common_actions_try_again()}
                  </Button>
                </div>
              {/snippet}

              {#snippet empty()}
                {#if term === ""}
                  <p class="px-5 py-6 text-pretty text-[13px] text-muted-foreground">
                    {m.chat_import_discord_people_picker_nobody_left()}
                  </p>
                {:else}
                  <div class="flex flex-col items-center gap-2 px-5 py-6 text-center text-[13px]">
                    <p class="text-muted-foreground">
                      {m.common_feedback_no_matches_for({ query: term })}
                    </p>
                    <button
                      type="button"
                      class="rounded-md px-2 py-1 font-medium text-foreground underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      onclick={clearSearch}
                    >
                      {m.chat_import_search_clear()}
                    </button>
                  </div>
                {/if}
              {/snippet}
            </ZeroVirtualList>
          </div>
        </div>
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

{#snippet memberRow(member: WorkspaceMemberPageRow, divided: boolean)}
  {@const available = isPickable(member)}
  <!-- biome-ignore lint/a11y/useSemanticElements: virtual list row wrappers sit between the list and its rows -->
  <div role="listitem" class={cn(divided && "border-t border-border/50")}>
    <button
      type="button"
      class="flex h-12 w-full items-center gap-3 px-5 text-left text-[13px] transition-colors duration-150 ease-out hover:bg-muted/40 focus-visible:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:cursor-default disabled:hover:bg-transparent"
      disabled={!available}
      onclick={() => pick(member)}
    >
      <FacehashAvatar
        id={member.id}
        name={member.user?.name ?? ""}
        imageUrl={member.user?.image ?? null}
        class={cn("size-7 shrink-0 rounded-full", !available && "opacity-50")}
      />
      <span class={cn("flex min-w-0 flex-1 flex-col leading-4", !available && "opacity-50")}>
        <span class="truncate font-medium text-foreground">{member.user?.name}</span>
        <span class="truncate text-muted-foreground">{member.user?.email}</span>
      </span>
      {#if HashSet.has(excludedMemberIds, member.id)}
        <span class="shrink-0 text-muted-foreground">
          {m.chat_import_discord_people_picker_paired()}
        </span>
      {/if}
    </button>
  </div>
{/snippet}
