<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { queries } from "@reintersect/zero";
  import type { SvelteMap } from "svelte/reactivity";
  import Search from "@lucide/svelte/icons/search";
  import X from "@lucide/svelte/icons/x";
  import { Badge, Command, type CommandRef, Popover } from "@reintersect/ui";
  import AvatarWrapper from "$lib/components/ui/AvatarWrapper.svelte";

  type OrgMember = QueryResultType<typeof queries.orgs.orgMembers>[number];
  type CircleMember = QueryResultType<typeof queries.circles.members>[number];

  interface StagedMember {
    memberId: string;
    firstName: string;
    lastName: string;
  }

  interface Props {
    selectedMembers: SvelteMap<string, StagedMember>;
    search: string;
    filteredResults: OrgMember[];
    matchingExistingMembers: CircleMember[];
    onSelect: (member: OrgMember) => void;
    onConfirm: () => void;
  }

  let {
    selectedMembers,
    search = $bindable(),
    filteredResults,
    matchingExistingMembers,
    onSelect,
    onConfirm,
  }: Props = $props();

  let popoverOpen = $state(false);
  let inputRef: HTMLInputElement | null = $state(null);
  let commandRef: CommandRef = $state(null)!;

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

    if (e.key === "Backspace" && search === "" && selectedMembers.size > 0) {
      const lastKey = [...selectedMembers.keys()].at(-1);
      if (lastKey) selectedMembers.delete(lastKey);
    }
  };

  const hasResults = $derived(filteredResults.length > 0 || matchingExistingMembers.length > 0);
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
        {#each selectedMembers as [ id, member ] (id)}
          <Badge variant="secondary" class="flex items-center gap-1 py-0.5 pl-1 pr-1.5">
            <AvatarWrapper memberId={id} class="size-4" />
            <span>{member.firstName} {member.lastName}</span>
            <button
              type="button"
              class="ml-0.5 rounded-full p-0.5 hover:bg-muted"
              onclick={(e) => {
                e.stopPropagation();
                selectedMembers.delete(id);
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
          placeholder={selectedMembers.size === 0 ? "Search for a teammate..." : ""}
          bind:value={search}
          onkeydown={handleKeyDown}
          oninput={() => {
            if (search.trim().length > 0) {
              popoverOpen = true;
            }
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
    {#if search && hasResults}
      <Command.Root shouldFilter={false} bind:commandRef>
        <Command.List>
          {#each filteredResults as member (member.id)}
            <Command.Item
              value={member.id}
              onSelect={() => {
                onSelect(member);
                popoverOpen = false;
                inputRef?.focus();
              }}
            >
              <AvatarWrapper memberId={member.id} class="size-6" />
              <span>
                {member.user?.firstName}
                {member.user?.lastName}
              </span>
            </Command.Item>
          {/each}
          {#if matchingExistingMembers.length > 0}
            <Command.Separator />
            <Command.Group heading="Already in this circle">
              {#each matchingExistingMembers as teamMember (teamMember.id)}
                <Command.Item value={`existing-${teamMember.id}`} class="opacity-50" disabled>
                  <AvatarWrapper memberId={teamMember.member?.id ?? ""} class="size-6" />
                  <span>
                    {teamMember.member?.user?.firstName}
                    {teamMember.member?.user?.lastName}
                  </span>
                </Command.Item>
              {/each}
            </Command.Group>
          {/if}
        </Command.List>
      </Command.Root>
    {/if}
  </Popover.Content>
</Popover.Root>
