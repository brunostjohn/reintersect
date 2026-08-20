<script lang="ts">
  import { InteractiveMention } from "@reintersect/tiptap-svelte";
  import { queries } from "@reintersect/zero";
  import { useZeroQuery } from "$lib/components/zero";

  interface Props {
    id?: string;
    slug?: string;
  }

  const { id, slug }: Props = $props();

  const byIdQuery = useZeroQuery(() => (id ? queries.circles.byId({ circleId: id }) : undefined));
  const bySlugQuery = useZeroQuery(() =>
    !id && slug ? queries.circles.findBySlug({ teamSlug: slug }) : undefined,
  );
  const circle = $derived(byIdQuery.current ?? bySlugQuery.current);
</script>

<InteractiveMention
  id={circle?.id ?? id ?? null}
  itemType="circle"
  text={circle?.name ?? ""}
  emoji={circle?.emoji}
/>
