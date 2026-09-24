<script lang="ts">
  import type { ShareCircleGrant, ShareMemberGrant, ShareOwner } from "./types";
  import type { ConversationShares } from "./useConversationShares.svelte";
  import LogOut from "@lucide/svelte/icons/log-out";
  import X from "@lucide/svelte/icons/x";
  import { Button, buttonVariants, ResponsiveDialog } from "@reintersect/ui";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import RowAvatar from "$lib/components/ui/RowAvatar.svelte";
  import { testIdProps } from "$lib/utils";

  interface Props {
    owner: ShareOwner | undefined;
    circleGrants: readonly ShareCircleGrant[];
    memberGrants: readonly ShareMemberGrant[];
    isOwner: boolean;
    shares: ConversationShares;
  }

  const { owner, circleGrants, memberGrants, isOwner, shares }: Props = $props();

  const auth = useAuthContext();
  let confirmLeave = $state(false);
  let leaving = $state(false);

  const leave = async () => {
    leaving = true;
    try {
      await shares.leave();
    } finally {
      leaving = false;
      confirmLeave = false;
    }
  };
</script>

<div class="max-h-60 overflow-y-auto">
  {#if owner}
    <div
      class="flex h-9 items-center gap-2.5 rounded-lg px-2 hover:bg-muted/50"
      {...testIdProps("shareAccessRow")}
    >
      <RowAvatar
        sizes="24px"
        memberId={owner.id}
        user={owner.user ?? null}
        class="size-6 shrink-0"
      />
      <span class="min-w-0 flex-1 truncate text-sm">{owner.user?.name}</span>
      <span class="shrink-0 text-xs text-muted-foreground">Owner</span>
    </div>
  {/if}
  {#each circleGrants as grant (grant.id)}
    {#if grant.team}
      <div
        class="flex h-9 items-center gap-2.5 rounded-lg px-2 hover:bg-muted/50"
        {...testIdProps("shareAccessRow")}
      >
        <span
          class="grid size-6 shrink-0 place-items-center rounded-full bg-zinc-700 text-[13px] leading-none"
          >{grant.team.emoji ?? "#"}</span
        >
        <span class="min-w-0 flex-1 truncate text-sm">{grant.team.name}</span>
        {#if isOwner}
          {@render removeButton(`Stop sharing with ${grant.team.name}`, () => shares.removeCircle(grant.teamId))}
        {:else}
          <span class="shrink-0 text-xs text-muted-foreground">Circle</span>
        {/if}
      </div>
    {/if}
  {/each}
  {#each memberGrants as grant (grant.id)}
    <div
      class="flex h-9 items-center gap-2.5 rounded-lg px-2 hover:bg-muted/50"
      {...testIdProps("shareAccessRow")}
    >
      <RowAvatar
        sizes="24px"
        memberId={grant.memberId}
        user={grant.member?.user ?? null}
        class="size-6 shrink-0"
      />
      <span class="min-w-0 flex-1 truncate text-sm">{grant.member?.user?.name}</span>
      {#if isOwner}
        {@render removeButton(`Stop sharing with ${grant.member?.user?.name ?? "this member"}`, () => shares.removeMember(grant.memberId))}
      {:else if grant.memberId === auth.memberId}
        <span class="shrink-0 text-xs text-muted-foreground">You</span>
      {/if}
    </div>
  {/each}
</div>

{#if !isOwner}
  <div class="mx-1 my-1.5 h-px bg-card-foreground/10"></div>
  <Button
    variant="ghost"
    class="h-9 w-full justify-start gap-2.5 rounded-lg px-2 text-sm font-normal text-red-400 hover:bg-red-500/[0.12] hover:text-red-400"
    onclick={() => confirmLeave = true}
  >
    <span class="grid w-6 place-items-center"><LogOut class="size-4" /></span>
    Leave conversation
  </Button>
{/if}

<ResponsiveDialog.Root variant="alert" bind:open={confirmLeave}>
  <ResponsiveDialog.Content>
    <ResponsiveDialog.Header>
      <ResponsiveDialog.Title>Leave conversation?</ResponsiveDialog.Title>
      <ResponsiveDialog.Description>
        This removes the conversation from your sidebar and removes your direct invitation. Access
        through a circle is unchanged.
      </ResponsiveDialog.Description>
    </ResponsiveDialog.Header>
    <ResponsiveDialog.Footer>
      <ResponsiveDialog.Cancel disabled={leaving}>Cancel</ResponsiveDialog.Cancel>
      <ResponsiveDialog.Action
        class={buttonVariants({ variant: "destructive" })}
        disabled={leaving}
        onclick={() => void leave()}
      >
        {leaving ? "Leaving…" : "Leave conversation"}
      </ResponsiveDialog.Action>
    </ResponsiveDialog.Footer>
  </ResponsiveDialog.Content>
</ResponsiveDialog.Root>

{#snippet removeButton(label: string, onRemove: () => void)}
  <Button
    variant="ghost"
    size="icon"
    aria-label={label}
    class="-mr-1 size-6 shrink-0 rounded-sm text-muted-foreground hover:text-foreground"
    onclick={onRemove}
  >
    <X class="size-3.5" />
  </Button>
{/snippet}
