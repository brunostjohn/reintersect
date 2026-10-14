<script lang="ts">
  import type { MemberHover } from "$lib/components/identity/memberHover.svelte";
  import { m } from "@reintersect/copy/messages";
  import { HoverCard } from "@reintersect/ui";
  import { goto } from "$app/navigation";
  import { circleAboutPath } from "$lib/components/circleChat/pane/paneUrls";
  import { MEMBER_HOVER_CLOSE_DELAY_MS } from "$lib/components/identity/memberHover.svelte";
  import CircleCard from "./CircleCard.svelte";
  import { CIRCLE_CARD_SURFACE_CLASS, isPlainClick } from "./circleCard";
  import { useCircleCard } from "./useCircleCard.svelte";

  interface Props {
    slug: string;
    hover: MemberHover;
  }

  const { slug, hover }: Props = $props();

  const card = useCircleCard(() => slug);

  const open = $derived(hover.open && !card.unavailable);
  const label = $derived(
    card.circle ? m.circle_about_label({ name: card.circle.name }) : m.common_status_loading(),
  );

  const openAbout = (event: MouseEvent) => {
    hover.dismiss();
    if (!isPlainClick(event)) return;

    event.preventDefault();
    void goto(circleAboutPath(slug), { state: { circleAboutFrom: "hover_card" } });
  };
</script>

<HoverCard.Root bind:open={() => open, hover.setOpen} closeDelay={MEMBER_HOVER_CLOSE_DELAY_MS}>
  <HoverCard.Content
    bind:ref={hover.card}
    customAnchor={hover.anchor}
    class="{CIRCLE_CARD_SURFACE_CLASS} relative mt-0 before:absolute before:inset-x-0 before:h-2 data-[side=bottom]:before:-top-2 data-[side=top]:before:-bottom-2"
    align="start"
    sideOffset={6}
    role="dialog"
    aria-label={label}
    data-circle-card={slug}
    onpointerenter={hover.enter}
    onpointerleave={hover.leave}
  >
    <CircleCard
      circle={card.circle}
      faces={card.faces}
      memberCount={card.memberCount}
      action={card.action}
      joinPending={card.joinPending}
      onjoin={card.join}
      onnavigate={hover.dismiss}
      onopenabout={openAbout}
    />
  </HoverCard.Content>
</HoverCard.Root>
