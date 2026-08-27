<script lang="ts">
  import type { ShareCircleGrant, ShareMemberGrant, ShareOwner } from "./types";
  import type { ConversationShares } from "./useConversationShares.svelte";
  import X from "@lucide/svelte/icons/x";
  import { Button, ScrollArea } from "@reintersect/ui";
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
</script>

<div class="flex flex-col gap-2">
  <p class="text-sm font-medium text-muted-foreground">People with access</p>

  <ScrollArea.Root class="max-h-60">
    <div class="flex flex-col gap-1">
      {#if owner}
        <div
          class="flex items-center justify-between rounded-md py-1.5"
          {...testIdProps("shareAccessRow")}
        >
          <div class="flex min-w-0 items-center gap-2">
            <RowAvatar memberId={owner.id} user={owner.user ?? null} class="size-8 shrink-0" />
            <span class="min-w-0 truncate text-sm">{owner.user?.name}</span>
          </div>
          <span class="shrink-0 text-xs text-muted-foreground">Owner</span>
        </div>
      {/if}

      {#each circleGrants as grant (grant.id)}
        {#if grant.team}
          <div
            class="flex items-center justify-between rounded-md py-1.5"
            {...testIdProps("shareAccessRow")}
          >
            <div class="flex min-w-0 items-center gap-2">
              <span class="grid size-8 shrink-0 place-items-center rounded-full bg-muted text-base">
                {grant.team.emoji ?? "#"}
              </span>
              <span class="min-w-0 truncate text-sm">{grant.team.name}</span>
            </div>

            {#if isOwner}
              {@render removeButton(`Stop sharing with ${grant.team.name}`, () =>
                shares.removeCircle(grant.teamId),
              )}
            {/if}
          </div>
        {/if}
      {/each}

      {#each memberGrants as grant (grant.id)}
        <div
          class="flex items-center justify-between rounded-md py-1.5"
          {...testIdProps("shareAccessRow")}
        >
          <div class="flex min-w-0 items-center gap-2">
            <RowAvatar
              memberId={grant.memberId}
              user={grant.member?.user ?? null}
              class="size-8 shrink-0"
            />
            <span class="min-w-0 truncate text-sm">{grant.member?.user?.name}</span>
          </div>

          {#if isOwner}
            {@render removeButton(
              `Stop sharing with ${grant.member?.user?.name ?? "this member"}`,
              () => shares.removeMember(grant.memberId),
            )}
          {:else if grant.memberId === auth.memberId}
            <Button
              size="sm"
              variant="ghost"
              class="h-7 shrink-0 px-2 text-xs text-muted-foreground"
              onclick={() => void shares.leave()}
            >
              Leave
            </Button>
          {/if}
        </div>
      {/each}
    </div>
  </ScrollArea.Root>
</div>

{#snippet removeButton(label: string, onRemove: () => void)}
  <button
    type="button"
    aria-label={label}
    class="rounded-sm p-0.5 text-muted-foreground transition-colors hover:text-foreground"
    onclick={onRemove}
  >
    <X class="size-3.5" />
  </button>
{/snippet}
