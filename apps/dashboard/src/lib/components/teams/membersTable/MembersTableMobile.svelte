<script lang="ts">
  import type { CircleMember } from "$lib/components/teams/membersTable/types";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import { m } from "@reintersect/copy/messages";
  import { userDisplayName } from "@reintersect/effect/clientUtils";
  import AvatarWrapper from "$lib/components/ui/AvatarWrapper.svelte";

  interface Props {
    members: CircleMember[];
    onSelect: (member: CircleMember) => void;
  }

  const { members, onSelect }: Props = $props();
</script>

<div class="overflow-hidden rounded-xl border border-muted-foreground/20">
  {#each members as member, index (member.id)}
    {@const circleMember = member.member}
    {@const user = circleMember?.user}
    {#if circleMember && user}
      <button
        type="button"
        class="flex min-h-16 w-full items-center gap-3 px-4 text-left transition-colors [-webkit-tap-highlight-color:transparent] hover:bg-accent/30 focus-visible:bg-accent/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
        onclick={() => onSelect(member)}
        aria-label={m.circles_members_manage_person({ name: userDisplayName(user) })}
      >
        <AvatarWrapper
          sizes="36px"
          memberId={circleMember.id}
          user={user ?? null}
          class="size-9 shrink-0"
        />
        <span class="min-w-0 flex-1">
          <span class="block truncate text-sm font-medium">{userDisplayName(user)}</span>
          <span class="block truncate text-xs text-muted-foreground">{user.email}</span>
        </span>
        <span class="text-xs capitalize text-muted-foreground">{member.role}</span>
        <ChevronRight class="size-4 shrink-0 text-muted-foreground" />
      </button>
      {#if index < members.length - 1}
        <div class="ml-16 border-t border-border/50"></div>
      {/if}
    {/if}
  {:else}
    <div class="p-6 text-center text-sm text-muted-foreground">
      {m.common_feedback_no_results()}
    </div>
  {/each}
</div>
