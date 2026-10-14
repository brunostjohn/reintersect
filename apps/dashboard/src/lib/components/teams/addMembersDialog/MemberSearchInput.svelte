<script module lang="ts">
  const MEMBER_SEARCH_RESULTS_LIMIT = 30;

  const MEMBER_SEARCH_EXISTING_LIMIT = 10;
</script>

<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { queries } from "@reintersect/zero";
  import type { SvelteMap } from "svelte/reactivity";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import Search from "@lucide/svelte/icons/search";
  import X from "@lucide/svelte/icons/x";
  import { m } from "@reintersect/copy/messages";
  import { profileName, userDisplayName } from "@reintersect/effect/clientUtils";
  import { Badge, Command, type CommandRef, cn, Popover } from "@reintersect/ui";
  import { Array } from "effect";
  import AvatarWrapper from "$lib/components/ui/AvatarWrapper.svelte";

  type OrgMember = QueryResultType<typeof queries.orgs.orgMembers>[number];
  type OrgMemberWithUser = OrgMember & { user: NonNullable<OrgMember["user"]> };

  interface StagedMember {
    memberId: string;
    user: NonNullable<OrgMember["user"]>;
  }

  interface Props {
    selectedMembers: SvelteMap<string, StagedMember>;
    search: string;
    orgMembers: OrgMember[];
    loading: boolean;
    filteredResults: OrgMember[];
    matchingExistingMembers: OrgMember[];
    onSelect: (member: OrgMember) => void;
    onConfirm: () => void;
    class?: string;
  }

  let {
    selectedMembers,
    search = $bindable(),
    orgMembers,
    loading,
    filteredResults,
    matchingExistingMembers,
    onSelect,
    onConfirm,
    class: className,
  }: Props = $props();

  let popoverOpen = $state(false);
  let inputRef: HTMLInputElement | null = $state(null);
  let commandRef: CommandRef = $state(null)!;

  const orgMemberUsers = $derived(
    new Map(
      orgMembers
        .filter((member): member is OrgMemberWithUser => !!member.user)
        .map((member) => [member.id, member.user]),
    ),
  );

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
  const shownResults = $derived(Array.take(filteredResults, MEMBER_SEARCH_RESULTS_LIMIT));
  const shownExistingMembers = $derived(
    Array.take(matchingExistingMembers, MEMBER_SEARCH_EXISTING_LIMIT),
  );
</script>

<Popover.Root bind:open={popoverOpen}>
  <Popover.Trigger>
    {#snippet child({ props })}
      <div
        {...props}
        role="combobox"
        aria-expanded={popoverOpen}
        tabindex="-1"
        class={cn(
          "flex w-full cursor-text flex-wrap items-center gap-1.5 rounded-md border bg-transparent px-3 py-2 text-sm ring-offset-background focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2",
          className,
        )}
        onclick={() => inputRef?.focus()}
        onkeydown={(e) => {
          if (e.key === " " || e.key === "Enter") {
            e.stopPropagation();
          }
        }}
      >
        <Search class="size-4 shrink-0 text-muted-foreground" />
        {#each selectedMembers as [id, member] (id)}
          <Badge variant="secondary" class="flex items-center gap-1 py-0.5 pl-1 pr-1.5">
            <AvatarWrapper
              sizes="16px"
              memberId={id}
              user={orgMemberUsers.get(id) ?? member.user}
              class="size-4"
            />
            <span>{profileName(orgMemberUsers.get(id) ?? member.user)}</span>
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
          placeholder={selectedMembers.size === 0 ? m.circles_add_members_search_placeholder() : ""}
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
    {#if search}
      {#if hasResults}
        <Command.Root shouldFilter={false} bind:commandRef>
          <Command.List>
            {#each shownResults as member (member.id)}
              <Command.Item
                value={member.id}
                onSelect={() => {
                  onSelect(member);
                  popoverOpen = false;
                  inputRef?.focus();
                }}
              >
                <AvatarWrapper
                  sizes="24px"
                  memberId={member.id}
                  user={member.user ?? null}
                  class="size-6"
                  presence
                />
                <span>
                  {userDisplayName(member.user)}
                </span>
              </Command.Item>
            {/each}
            {#if shownExistingMembers.length > 0}
              <Command.Separator />
              <Command.Group heading={m.circles_add_members_already_in_circle()}>
                {#each shownExistingMembers as member (member.id)}
                  <Command.Item value={`existing-${member.id}`} class="opacity-50" disabled>
                    <AvatarWrapper
                      sizes="24px"
                      memberId={member.id}
                      user={member.user ?? null}
                      class="size-6"
                      presence
                    />
                    <span>
                      {userDisplayName(member.user)}
                    </span>
                  </Command.Item>
                {/each}
              </Command.Group>
            {/if}
          </Command.List>
        </Command.Root>
      {:else if loading}
        <div class="flex items-center gap-2 px-3 py-2 text-sm text-muted-foreground" role="status">
          <LoaderCircle class="size-4 animate-spin" />
          {m.circles_add_members_loading_teammates()}
        </div>
      {/if}
    {/if}
  </Popover.Content>
</Popover.Root>
