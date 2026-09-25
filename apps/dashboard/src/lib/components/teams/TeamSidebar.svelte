<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import Plus from "@lucide/svelte/icons/plus";
  import { m } from "@reintersect/copy/messages";
  import { userDisplayName } from "@reintersect/effect/clientUtils";
  import { queries } from "@reintersect/zero";
  import { openAddMembersDialog } from "$lib/components/teams/addMembersDialogState.svelte";
  import AvatarWrapper from "$lib/components/ui/AvatarWrapper.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { useOrgMembersPrefetchIntent } from "$lib/prefetches/useOrgMembersPrefetchIntent.svelte";

  interface Props {
    canAddMembers: boolean;
    members: NonNullable<QueryResultType<typeof queries.circles.thisCircle>>["teamMembers"];
    slug: string;
  }

  const { canAddMembers, members, slug }: Props = $props();

  const meMemberQuery = useZeroQuery(() => queries.people.meMember());
  const memberPrefetchIntent = useOrgMembersPrefetchIntent();
</script>

<aside class="hidden xl:col-start-2 xl:row-start-1 xl:block">
  <p class="mb-3 text-xs font-semibold uppercase tracking-[0.06em] text-muted-foreground">
    {m.common_labels_members()}
  </p>
  <ul class="flex w-full flex-col gap-1" aria-label={m.circles_sidebar_members_label()}>
    {#if meMemberQuery.current}
      <li class="flex min-w-0 items-center gap-2.5 px-1 py-1">
        <AvatarWrapper
          sizes="24px"
          memberId={meMemberQuery.current.id}
          user={meMemberQuery.current.user ?? null}
          class="size-6"
        />
        <p class="min-w-0 truncate text-sm">
          {userDisplayName(meMemberQuery.current.user)}
        </p>
      </li>
    {/if}
    {#each members ?? [] as member (member.id)}
      <li class="flex min-w-0 items-center gap-2.5 px-1 py-1">
        <AvatarWrapper
          sizes="24px"
          memberId={member.memberId}
          user={member.member?.user ?? null}
          class="size-6"
        />
        <p class="min-w-0 truncate text-sm">
          {userDisplayName(member.member?.user)}
        </p>
      </li>
    {/each}
    {#if canAddMembers}
      <li>
        <button
          type="button"
          class="flex w-full items-center gap-2.5 rounded-md px-1 py-1 text-sm text-muted-foreground transition-colors hover:bg-muted-foreground/25 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onclick={() => openAddMembersDialog(slug)}
          {@attach memberPrefetchIntent.attach}
        >
          <span class="flex size-6 shrink-0 items-center justify-center" aria-hidden="true">
            <Plus class="size-3.5" />
          </span>
          <span>{m.circles_sidebar_add_member()}</span>
        </button>
      </li>
    {/if}
  </ul>
</aside>
