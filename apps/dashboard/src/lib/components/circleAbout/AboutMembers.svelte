<script module lang="ts">
  import type { MemberPresence } from "@reintersect/effect/schema";

  const MEMBER_LIMIT = 12;

  const offline = (): MemberPresence => "offline";
</script>

<script lang="ts">
  import type { CircleMember, CircleMemberCount } from "./types";
  import Plus from "@lucide/svelte/icons/plus";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { Array } from "effect";
  import { MemberHoverCard } from "$lib/components/identity";
  import { openAddMembersDialog } from "$lib/components/teams/addMembersDialogState.svelte";
  import RowAvatar from "$lib/components/ui/RowAvatar.svelte";
  import SettingsPrefetch from "$lib/prefetches/SettingsPrefetch.svelte";
  import { useCircleMembersPrefetchIntent } from "$lib/prefetches/useCircleMembersPrefetchIntent.svelte";
  import { usePrefetchIntent } from "$lib/prefetches/usePrefetchIntent.svelte";
  import { usePresence } from "$lib/presence";
  import AboutSection from "./AboutSection.svelte";
  import { circleMembersSettingsHref, openSettingsLink } from "./aboutLinks";
  import { ABOUT_ROW_CLASS } from "./aboutRows";
  import { sortByPresence } from "./circleCard";

  interface Props {
    slug: string;
    members: ReadonlyArray<CircleMember>;
    count: CircleMemberCount | undefined;
    canAddMembers: boolean;
  }

  const { slug, members, count, canAddMembers }: Props = $props();

  const presence = usePresence();
  const memberPrefetchIntent = useCircleMembersPrefetchIntent(() => slug);
  const seeAllIntent = usePrefetchIntent();

  const sorted = $derived(sortByPresence(members, presence?.presenceOf ?? offline));
  const shown = $derived(Array.take(sorted, MEMBER_LIMIT));
  const seeAllLabel = $derived.by(() => {
    if (count === undefined) return undefined;
    if (count.capped) return m.circle_about_members_see_all_capped({ count: count.count });

    return count.count > shown.length
      ? m.circle_about_members_see_all({ count: count.count })
      : undefined;
  });
</script>

<AboutSection
  name="members"
  label={m.common_labels_members()}
  count={count?.count}
  capped={count?.capped}
>
  {#snippet actions()}
    {#if canAddMembers}
      <Button
        variant="ghost"
        size="icon"
        class="size-7 text-muted-foreground hover:text-foreground"
        aria-label={m.circles_sidebar_add_member()}
        title={m.circles_sidebar_add_member()}
        data-circle-about-add-member=""
        onclick={() => openAddMembersDialog(slug)}
        {@attach memberPrefetchIntent.attach}
      >
        <Plus class="size-4" aria-hidden="true" />
      </Button>
    {/if}
  {/snippet}

  <ul class="flex flex-col" aria-label={m.circles_sidebar_members_label()}>
    {#each shown as member (member.id)}
      <li class="min-w-0">
        <MemberHoverCard memberId={member.memberId} prefetchDm class={ABOUT_ROW_CLASS}>
          <RowAvatar
            memberId={member.memberId}
            user={member.user}
            sizes="24px"
            class="size-6 shrink-0"
            presence
          />
          <span class="min-w-0 truncate text-[13px] leading-5 text-foreground">{member.name}</span>
        </MemberHoverCard>
      </li>
    {/each}
  </ul>

  {#if seeAllIntent.active}
    <SettingsPrefetch href={circleMembersSettingsHref(slug)} />
  {/if}

  {#if seeAllLabel}
    <a
      href={circleMembersSettingsHref(slug)}
      class="-ml-2 flex h-8 w-fit items-center rounded-md px-2 text-[13px] text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      data-circle-about-all-members=""
      onclick={openSettingsLink}
      {@attach seeAllIntent.attach}
    >
      {seeAllLabel}
    </a>
  {/if}
</AboutSection>
