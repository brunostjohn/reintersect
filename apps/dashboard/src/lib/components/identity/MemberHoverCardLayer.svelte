<script lang="ts">
  import type { MemberHoverState } from "./memberHover.svelte";
  import { m } from "@reintersect/copy/messages";
  import { userDisplayName } from "@reintersect/effect/clientUtils";
  import { HoverCard } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { memberPresence } from "@reintersect/zero/helpers";
  import { useZeroQuery } from "@reintersect/zero-svelte";
  import { INTENT_PREFETCH_TTL } from "$lib/prefetches/usePrefetchIntent.svelte";
  import MemberCard from "./MemberCard.svelte";
  import { MEMBER_CARD_SURFACE_CLASS } from "./memberCard";
  import { MEMBER_HOVER_CLOSE_DELAY_MS } from "./memberHover.svelte";

  interface Props {
    memberId: string;
    hover: MemberHoverState;
  }

  const { memberId, hover }: Props = $props();

  const personQuery = useZeroQuery(() => queries.people.person({ memberId }), {
    ttl: INTENT_PREFETCH_TTL,
  });
  const profileQuery = useZeroQuery(() => queries.memberProfile.byMember({ memberId }), {
    ttl: INTENT_PREFETCH_TTL,
  });
  const profileKnown = $derived(
    profileQuery.current !== undefined || profileQuery.complete || profileQuery.error !== undefined,
  );
  const person = $derived(
    profileKnown && personQuery.current !== undefined
      ? { ...personQuery.current, ...memberPresence(personQuery.current) }
      : undefined,
  );
  const profile = $derived(profileQuery.current ?? null);
  const unavailable = $derived(personQuery.notFound || personQuery.error !== undefined);
  const open = $derived(hover.open && !unavailable);
  const label = $derived(
    person?.user
      ? m.member_card_label({ name: userDisplayName(person.user) })
      : m.common_status_loading(),
  );
</script>

<HoverCard.Root bind:open={() => open, hover.setOpen} closeDelay={MEMBER_HOVER_CLOSE_DELAY_MS}>
  <HoverCard.Content
    bind:ref={hover.card}
    customAnchor={hover.anchor}
    class="{MEMBER_CARD_SURFACE_CLASS} relative mt-0 before:absolute before:inset-x-0 before:h-2 data-[side=bottom]:before:-top-2 data-[side=top]:before:-bottom-2"
    align="start"
    sideOffset={6}
    role="dialog"
    aria-label={label}
    data-member-card={memberId}
    onpointerenter={hover.enter}
    onpointerleave={hover.leave}
  >
    <MemberCard {memberId} {person} {profile} onnavigate={hover.dismiss} />
  </HoverCard.Content>
</HoverCard.Root>
