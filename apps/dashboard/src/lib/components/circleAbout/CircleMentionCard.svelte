<script lang="ts">
  import { goto } from "$app/navigation";
  import { circleAboutPath } from "$lib/components/circleChat/pane/paneUrls";
  import CircleCard from "./CircleCard.svelte";
  import { isPlainClick } from "./circleCard";
  import { useCircleCard } from "./useCircleCard.svelte";

  interface Props {
    slug: string;
  }

  const { slug }: Props = $props();

  const card = useCircleCard(() => slug);

  const openAbout = (event: MouseEvent) => {
    if (!isPlainClick(event)) return;

    event.preventDefault();
    void goto(circleAboutPath(slug), { state: { circleAboutFrom: "hover_card" } });
  };
</script>

<CircleCard
  circle={card.circle}
  faces={card.faces}
  memberCount={card.memberCount}
  action={card.action}
  joinPending={card.joinPending}
  onjoin={card.join}
  onopenabout={openAbout}
/>
