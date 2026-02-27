<script lang="ts">
  import { Avatar } from "@reintersect/ui";
  import type { QueryResultType } from "@reintersect/database/zero";
  import { wrapApollo } from "$lib/utils";
  import { useZeroQuery } from "$lib/components/zero";
  import { queries } from "@reintersect/backend/zero";

  interface Props {
    members: NonNullable<QueryResultType<typeof queries.circles.thisCircle>>["teamMembers"];
  }

  const { members }: Props = $props();

  const meMemberQuery = useZeroQuery((ctx) => queries.people.meMember({ memberId: ctx.memberId }));

  const memberCount = $derived(members?.length ?? 0);
  const hasMoreMembers = $derived(memberCount > (members?.length ?? 0));
</script>

<div class="w-[30%]">
  <!-- <p class="text-muted-foreground mb-3 text-xs font-semibold uppercase">Pinned</p>
  <ul class="mb-8 flex w-full flex-col gap-2">
    <li class="align-center flex flex-row items-center gap-2">
      <img
        src="https://upload.wikimedia.org/wikipedia/commons/thumb/d/d5/Slack_icon_2019.svg/1024px-Slack_icon_2019.svg.png"
        alt="Slack logo"
        class="h-4 w-4"
      />
      <p class="text-sm">Slack Channel</p>
      <ChevronRight class="text-muted-foreground ml-auto h-4 w-4" />
    </li>
    <li class="align-center flex flex-row items-center gap-2">
      <Book class="h-4 w-4 text-pink-300" />
      <p class="text-sm">Team Wiki</p>
      <ChevronRight class="text-muted-foreground ml-auto h-4 w-4" />
    </li>
    <li class="align-center flex flex-row items-center gap-2">
      <img src="https://cdn.worldvectorlogo.com/logos/jira-3.svg" alt="Jira logo" class="h-4 w-4" />
      <p class="text-sm">Jira Board</p>
      <ChevronRight class="text-muted-foreground ml-auto h-4 w-4" />
    </li>
  </ul> -->
  <p class="mb-3 text-xs font-semibold uppercase text-muted-foreground">Members</p>
  <ul class="mb-6 flex w-full flex-col gap-2">
    <li class="align-center flex flex-row items-center gap-2">
      <Avatar.Root class="h-4 w-4">
        <Avatar.Image
          src={wrapApollo(meMemberQuery.current?.user?.image)}
          alt={`${meMemberQuery.current?.user?.firstName}'s Profile'`}
        />
        <Avatar.Fallback class="text-[5px]">
          {meMemberQuery.current?.user?.firstName?.[0]}{meMemberQuery.current?.user?.lastName?.[0]}
        </Avatar.Fallback>
      </Avatar.Root>
      <p class="text-sm">
        {meMemberQuery.current?.user?.firstName}
        {meMemberQuery.current?.user?.lastName}
      </p>
    </li>
    {#each members ?? [] as member (member.id)}
      <li class="align-center flex flex-row items-center gap-2">
        <Avatar.Root class="h-4 w-4">
          <Avatar.Image
            src={wrapApollo(member.member!.user!.image)}
            alt={`${member.member!.user!.firstName}'s Profile'`}
          />
          <Avatar.Fallback class="text-[5px]">
            {member.member!.user!.firstName?.[0]}{member.member!.user!.lastName?.[0]}
          </Avatar.Fallback>
        </Avatar.Root>
        <p class="text-sm">{member.member!.user!.firstName} {member.member!.user!.lastName}</p>
      </li>
    {/each}
    {#if hasMoreMembers}
      <li class="align-center flex flex-row items-center gap-2">
        <Avatar.Root class="h-4 w-4">
          <Avatar.Fallback class="text-[5px]">
            +{memberCount - (members?.length ?? 0)}
          </Avatar.Fallback>
        </Avatar.Root>
        <p class="text-sm text-muted-foreground">
          {memberCount - (members?.length ?? 0)} more {memberCount - (members?.length ?? 0) === 1
            ? "member"
            : "members"}
        </p>
      </li>
    {/if}
  </ul>
</div>
