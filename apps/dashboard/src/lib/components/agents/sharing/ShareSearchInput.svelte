<script lang="ts">
  import type { SvelteMap } from "svelte/reactivity";
  import type { StagedCircleShare, StagedMemberShare, StagedShare } from "./types";
  import Search from "@lucide/svelte/icons/search";
  import X from "@lucide/svelte/icons/x";
  import { m } from "@reintersect/copy/messages";
  import { Badge, Command, type CommandRef, Popover } from "@reintersect/ui";
  import RowAvatar from "$lib/components/ui/RowAvatar.svelte";
  import { testIdProps } from "$lib/utils";
  import { stagedShareKey as stageKey } from "./shareOptions";

  interface Props {
    staged: SvelteMap<string, StagedShare>;
    search: string;
    circleOptions: StagedCircleShare[];
    peopleOptions: StagedMemberShare[];
    alreadyShared: StagedShare[];
    onSelect: (entry: StagedShare) => void;
    onConfirm: () => void;
  }

  let {
    staged,
    search = $bindable(),
    circleOptions,
    peopleOptions,
    alreadyShared,
    onSelect,
    onConfirm,
  }: Props = $props();

  let popoverOpen = $state(false);
  let inputRef: HTMLInputElement | null = $state(null);
  let commandRef: CommandRef = $state(null)!;

  const entryLabel = (entry: StagedShare) =>
    entry.kind === "member" ? (entry.user?.name ?? "") : entry.name;

  const handleSelect = (entry: StagedShare) => {
    onSelect(entry);
    popoverOpen = false;
    inputRef?.focus();
  };

  const handleKeyDown = (e: KeyboardEvent) => {
    if (e.key === "ArrowDown" && popoverOpen && commandRef) {
      e.preventDefault();
      commandRef.updateSelectedByItem(1);
      return;
    }

    if (e.key === "ArrowUp" && popoverOpen && commandRef) {
      e.preventDefault();
      commandRef.updateSelectedByItem(-1);
      return;
    }

    if ((e.key === "Enter" || e.key === "Tab") && !e.metaKey && popoverOpen && commandRef) {
      const allItems = commandRef.getValidItems();
      const selected = allItems.find(
        (item) => "commandItem" in item.dataset && "selected" in item.dataset,
      );
      if (selected) {
        e.preventDefault();
        selected.click();
      }
      return;
    }

    if (e.key === "Enter" && e.metaKey) {
      e.preventDefault();
      onConfirm();
      return;
    }

    if (e.key === "Backspace" && search === "" && staged.size > 0) {
      const lastKey = [...staged.keys()].at(-1);
      if (lastKey) staged.delete(lastKey);
    }
  };

  const hasResults = $derived(
    circleOptions.length > 0 || peopleOptions.length > 0 || alreadyShared.length > 0,
  );

  const nothingFound = $derived(search.trim().length > 0 && !hasResults);
</script>

<Popover.Root bind:open={popoverOpen}>
  <Popover.Trigger>
    {#snippet child({ props })}
      <div
        {...props}
        role="combobox"
        aria-expanded={popoverOpen}
        tabindex="-1"
        class="flex w-full cursor-text flex-wrap items-center gap-1.5 rounded-md border bg-transparent px-3 py-2 text-sm ring-offset-background focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2"
        onclick={() => inputRef?.focus()}
        onkeydown={(e) => {
          if (e.key === " " || e.key === "Enter") {
            e.stopPropagation();
          }
        }}
      >
        <Search class="size-4 shrink-0 text-muted-foreground" />
        {#each staged as [key, entry] (key)}
          <Badge variant="secondary" class="flex items-center gap-1 py-0.5 pl-1 pr-1.5">
            {#if entry.kind === "member"}
              <RowAvatar sizes="16px" memberId={entry.memberId} user={entry.user} class="size-4" />
            {:else}
              <span
                class="grid size-4 shrink-0 place-items-center rounded-full bg-muted text-[10px]"
              >
                {entry.emoji ?? "#"}
              </span>
            {/if}
            <span>{entryLabel(entry)}</span>
            <button
              type="button"
              aria-label={m.agents_share_remove_staged({ name: entryLabel(entry) })}
              class="ml-0.5 rounded-full p-0.5 hover:bg-muted"
              onclick={(e) => {
                e.stopPropagation();
                staged.delete(key);
                inputRef?.focus();
              }}
            >
              <X class="size-3" />
            </button>
          </Badge>
        {/each}
        <input
          bind:this={inputRef}
          type="text"
          class="min-w-[120px] flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground md:text-sm"
          placeholder={staged.size === 0 ? m.agents_share_search_placeholder() : ""}
          aria-label={m.agents_share_add_people()}
          {...testIdProps("shareSearchInput")}
          bind:value={search}
          onkeydown={handleKeyDown}
          oninput={() => {
            popoverOpen = search.trim().length > 0;
          }}
        >
      </div>
    {/snippet}
  </Popover.Trigger>

  <Popover.Content
    class="w-[var(--bits-popover-anchor-width)] p-0"
    align="start"
    sideOffset={4}
    onOpenAutoFocus={(e) => e.preventDefault()}
    onCloseAutoFocus={(e) => {
      e.preventDefault();
      inputRef?.focus();
    }}
  >
    {#if search.trim().length > 0}
      <Command.Root shouldFilter={false} bind:commandRef>
        <Command.List>
          {#if circleOptions.length > 0}
            <Command.Group heading={m.common_labels_circles()}>
              {#each circleOptions as circle (circle.teamId)}
                <Command.Item
                  value={`circle-${circle.teamId}`}
                  onSelect={() => handleSelect(circle)}
                >
                  <span
                    class="grid size-6 shrink-0 place-items-center rounded-full bg-muted text-xs"
                  >
                    {circle.emoji ?? "#"}
                  </span>
                  <span class="min-w-0 truncate">{circle.name}</span>
                </Command.Item>
              {/each}
            </Command.Group>
          {/if}

          {#if peopleOptions.length > 0}
            <Command.Group heading={m.common_labels_people()}>
              {#each peopleOptions as person (person.memberId)}
                <Command.Item
                  value={`member-${person.memberId}`}
                  onSelect={() => handleSelect(person)}
                >
                  <RowAvatar
                    sizes="24px"
                    memberId={person.memberId}
                    user={person.user}
                    class="size-6 shrink-0"
                    presence
                  />
                  <span class="min-w-0 truncate">{person.user?.name}</span>
                </Command.Item>
              {/each}
            </Command.Group>
          {/if}

          {#if alreadyShared.length > 0}
            <Command.Separator />
            <Command.Group heading={m.agents_share_already_has_access()}>
              {#each alreadyShared as entry (stageKey(entry))}
                <Command.Item value={`existing-${stageKey(entry)}`} class="opacity-50" disabled>
                  {#if entry.kind === "member"}
                    <RowAvatar
                      sizes="24px"
                      memberId={entry.memberId}
                      user={entry.user}
                      class="size-6 shrink-0"
                    />
                  {:else}
                    <span
                      class="grid size-6 shrink-0 place-items-center rounded-full bg-muted text-xs"
                    >
                      {entry.emoji ?? "#"}
                    </span>
                  {/if}
                  <span class="min-w-0 truncate">{entryLabel(entry)}</span>
                </Command.Item>
              {/each}
            </Command.Group>
          {/if}

          {#if nothingFound}
            <Command.Empty class="p-4 text-sm text-muted-foreground">
              {m.agents_share_no_results()}
            </Command.Empty>
          {/if}
        </Command.List>
      </Command.Root>
    {/if}
  </Popover.Content>
</Popover.Root>
