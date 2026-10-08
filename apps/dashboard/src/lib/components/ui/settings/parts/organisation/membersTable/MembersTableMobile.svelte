<script lang="ts">
  import type { WorkspaceMemberDetails } from "./types";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import { m } from "@reintersect/copy/messages";
  import { userDisplayName } from "@reintersect/effect/clientUtils";
  import AvatarWrapper from "$lib/components/ui/AvatarWrapper.svelte";

  interface Props {
    members: WorkspaceMemberDetails[];
    onSelect: (member: WorkspaceMemberDetails) => void;
  }

  const { members, onSelect }: Props = $props();
</script>

<div class="divide-y divide-border/50">
  {#each members as member (member.id)}
    <button
      type="button"
      class="flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-accent/30 focus-visible:bg-accent/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      onclick={() => onSelect(member)}
      aria-label={m.settings_workspace_members_view_details({ name: userDisplayName(member.user) })}
    >
      <AvatarWrapper
        sizes="36px"
        memberId={member.id}
        user={member.user ?? null}
        class="size-9 shrink-0"
      />
      <span class="min-w-0 flex-1">
        <span class="block truncate text-sm font-medium">{userDisplayName(member.user)}</span>
        <span class="block truncate text-xs text-muted-foreground">{member.user?.email}</span>
      </span>
      <span class="text-xs capitalize text-muted-foreground">{member.role}</span>
      <ChevronRight class="size-4 shrink-0 text-muted-foreground" />
    </button>
  {:else}
    <p class="p-6 text-center text-sm text-muted-foreground">{m.common_feedback_no_results()}</p>
  {/each}
</div>
