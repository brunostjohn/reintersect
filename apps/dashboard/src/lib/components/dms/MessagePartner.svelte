<script lang="ts">
  import CircleAlert from "@lucide/svelte/icons/circle-alert";
  import UserX from "@lucide/svelte/icons/user-x";
  import { m } from "@reintersect/copy/messages";
  import { userDisplayName } from "@reintersect/effect/clientUtils";
  import { Skeleton, SkeletonContext } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { IdentityName } from "$lib/components/identity";
  import AvatarWrapper from "$lib/components/ui/AvatarWrapper.svelte";
  import { useZeroQuery } from "$lib/components/zero";

  interface Props {
    memberId: string;
  }

  const { memberId }: Props = $props();

  const personQuery = useZeroQuery(() => queries.people.person({ memberId }));
</script>

<div class="flex min-w-0 flex-1 items-center gap-2">
  {#if personQuery.current}
    <AvatarWrapper
      sizes="28px"
      {memberId}
      user={personQuery.current.user ?? null}
      class="size-7 shrink-0"
    />
    <p class="min-w-0 truncate text-sm font-medium">
      <IdentityName name={userDisplayName(personQuery.current.user, "") || undefined} />
    </p>
    {#if personQuery.current.subtitle}
      <p class="min-w-0 flex-1 truncate text-xs text-muted-foreground">
        {personQuery.current.subtitle}
      </p>
    {/if}
  {:else if personQuery.loading}
    <SkeletonContext group="people-conversation-skeleton" timeToShowMs={500}>
      <div class="flex items-center gap-2">
        <Skeleton class="size-7 rounded-full" />
        <Skeleton class="h-4 w-24" />
      </div>
    </SkeletonContext>
  {:else if personQuery.error}
    <CircleAlert class="size-5 shrink-0 text-destructive" />
    <p class="min-w-0 truncate text-sm text-muted-foreground">
      {m.dms_partner_load_failed()}
    </p>
  {:else if personQuery.notFound}
    <UserX class="size-5 shrink-0 text-muted-foreground" />
    <p class="min-w-0 truncate text-sm text-muted-foreground">
      {m.dms_person_not_found()}
    </p>
  {/if}
</div>
