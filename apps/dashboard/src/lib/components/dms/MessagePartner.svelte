<script lang="ts">
  import type { Snippet } from "svelte";
  import CircleAlert from "@lucide/svelte/icons/circle-alert";
  import UserX from "@lucide/svelte/icons/user-x";
  import { m } from "@reintersect/copy/messages";
  import { userDisplayName } from "@reintersect/effect/clientUtils";
  import { Skeleton, SkeletonContext } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { memberPresence } from "@reintersect/zero/helpers";
  import DmCallButton from "$lib/components/calls/dm/DmCallButton.svelte";
  import { IdentityName } from "$lib/components/identity";
  import CustomStatus from "$lib/components/memberStatus/CustomStatus.svelte";
  import AvatarWrapper from "$lib/components/ui/AvatarWrapper.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { useMemberStatus } from "$lib/presence/customStatus.svelte";
  import { testIdProps } from "$lib/utils";

  interface Props {
    memberId: string;
    reason?: Snippet;
    afterName?: Snippet;
    trailing?: Snippet;
  }

  const { memberId, reason, afterName, trailing }: Props = $props();

  const personQuery = useZeroQuery(() => queries.people.person({ memberId }));
  const memberStatus = useMemberStatus(() =>
    personQuery.current === undefined ? undefined : memberPresence(personQuery.current),
  );
  const subtitle = $derived(memberStatus.displayed ? null : personQuery.current?.subtitle);
</script>

<div class="flex min-w-0 flex-1 items-center gap-2" {...testIdProps("dmPartner")}>
  {#if personQuery.current}
    <AvatarWrapper
      sizes="28px"
      {memberId}
      user={personQuery.current.user ?? null}
      class="size-7 shrink-0"
      presence
    />
    {#if reason}
      <div class="flex min-w-0 flex-1 flex-col">
        <p class="min-w-0 truncate text-sm font-medium">
          <IdentityName name={userDisplayName(personQuery.current.user, "") || undefined} />
        </p>
        {@render reason()}
      </div>
    {:else}
      <p class="min-w-0 truncate text-sm font-medium">
        <IdentityName name={userDisplayName(personQuery.current.user, "") || undefined} />
      </p>
      {#if memberStatus.displayed}
        <CustomStatus
          status={memberStatus.displayed}
          showText
          class="-ml-0.5 min-w-0 shrink-[999] text-xs text-muted-foreground"
        />
      {/if}
      {#if afterName}
        <div class="flex min-w-0 flex-1 items-center gap-2 @container/dm-partner">
          {#if subtitle}
            <p
              class="hidden min-w-0 truncate text-xs text-muted-foreground @[18rem]/dm-partner:block"
            >
              {subtitle}
            </p>
          {/if}
          {@render afterName()}
        </div>
      {:else if subtitle}
        <p class="min-w-0 flex-1 truncate text-xs text-muted-foreground">{subtitle}</p>
      {/if}
    {/if}
    <div class="ms-auto flex shrink-0 items-center gap-1">
      <DmCallButton
        partnerMemberId={memberId}
        partnerName={userDisplayName(personQuery.current.user, "")}
      />
      {@render trailing?.()}
    </div>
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
