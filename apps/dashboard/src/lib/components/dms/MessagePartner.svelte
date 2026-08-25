<script lang="ts">
  import CircleAlert from "@lucide/svelte/icons/circle-alert";
  import UserX from "@lucide/svelte/icons/user-x";
  import { userDisplayName } from "@reintersect/effect/clientUtils";
  import { Skeleton, SkeletonContext } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import AvatarWrapper from "$lib/components/ui/AvatarWrapper.svelte";
  import { useZeroQuery } from "$lib/components/zero";

  interface Props {
    memberId: string;
  }

  const { memberId }: Props = $props();

  const personQuery = useZeroQuery(() => queries.people.person({ memberId }));
</script>

{#if personQuery.current}
  <AvatarWrapper {memberId} user={personQuery.current.user ?? null} class="size-8 sm:size-10" />
  <div class="min-w-0">
    <p class="truncate text-sm font-semibold leading-tight sm:mb-1 sm:text-xl sm:leading-none">
      {userDisplayName(personQuery.current.user)}
    </p>
    {#if personQuery.current.subtitle}
      <p class="truncate text-xs leading-tight text-muted-foreground sm:text-sm sm:leading-none">
        {personQuery.current.subtitle}
      </p>
    {/if}
  </div>
{:else if personQuery.loading}
  <SkeletonContext group="people-conversation-skeleton" timeToShowMs={500}>
    <div class="flex items-center gap-2">
      <Skeleton class="size-8 rounded-full" />
      <div class="flex flex-col gap-1">
        <Skeleton class="h-4 w-24" />
        <Skeleton class="h-3 w-12" />
      </div>
    </div>
  </SkeletonContext>
{:else if personQuery.error}
  <div class="flex items-center gap-2">
    <CircleAlert class="size-6 shrink-0 text-destructive" />
    <p class="text-sm leading-none text-muted-foreground">
      There was an error loading this person.
    </p>
  </div>
{:else if personQuery.notFound}
  <div class="flex items-center gap-2">
    <UserX class="size-6 shrink-0 text-muted-foreground" />
    <p class="text-sm leading-none text-muted-foreground">
      This person does not exist or has been deleted.
    </p>
  </div>
{/if}
