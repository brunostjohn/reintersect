<script lang="ts">
  import type { MemberHoverState } from "$lib/components/identity/memberHover.svelte";
  import { m } from "@reintersect/copy/messages";
  import { HoverCard } from "@reintersect/ui";
  import { MEMBER_CARD_SURFACE_CLASS } from "$lib/components/identity/memberCard";
  import { MEMBER_HOVER_CLOSE_DELAY_MS } from "$lib/components/identity/memberHover.svelte";
  import PersonCard from "./PersonCard.svelte";
  import { usePersonCardData } from "./personCardData.svelte";

  interface Props {
    personId: string;
    name: string;
    hover: MemberHoverState;
  }

  const { personId, name, hover }: Props = $props();

  const data = usePersonCardData(() => personId);
</script>

<HoverCard.Root
  bind:open={() => hover.open, hover.setOpen}
  closeDelay={MEMBER_HOVER_CLOSE_DELAY_MS}
>
  <HoverCard.Content
    bind:ref={hover.card}
    customAnchor={hover.anchor}
    class="{MEMBER_CARD_SURFACE_CLASS} relative ms-0 before:absolute before:inset-y-0 before:w-2 data-[side=left]:before:-right-2 data-[side=right]:before:-left-2"
    side="right"
    align="start"
    sideOffset={8}
    collisionPadding={8}
    role="dialog"
    aria-label={m.people_card_label({ name })}
    data-person-card-peek={personId}
    onpointerenter={hover.enter}
    onpointerleave={hover.leave}
  >
    <PersonCard
      phase={data.phase}
      person={data.person}
      promises={data.promises}
      waits={data.waits}
      now={Date.now()}
      peek
      onretry={data.retry}
    />
  </HoverCard.Content>
</HoverCard.Root>
