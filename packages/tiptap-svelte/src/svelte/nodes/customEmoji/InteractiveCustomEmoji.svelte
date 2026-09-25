<script lang="ts">
  import { cn } from "@reintersect/ui";
  import { CustomEmojiImage } from "@reintersect/ui/customEmojiImage";
  import { queries } from "@reintersect/zero";
  import { useZeroQuery } from "@reintersect/zero-svelte";
  import { useOptionalCustomEmojiAdapter } from "./adapter.ts";
  import CustomEmojiCard from "./CustomEmojiCard.svelte";
  import CustomEmojiHoverShell from "./CustomEmojiHoverShell.svelte";
  import StaticCustomEmoji from "./StaticCustomEmoji.svelte";

  interface Props {
    id: string | null;
    name: string | null;
    class?: string;
  }

  const { id, name, class: className }: Props = $props();

  const adapter = useOptionalCustomEmojiAdapter();
  const record = $derived(id ? adapter?.byId(id) : undefined);

  let detailsActive = $state(false);
  const adderQuery = useZeroQuery(
    () =>
      detailsActive && record?.addedByMemberId
        ? queries.people.person({ memberId: record.addedByMemberId })
        : undefined,
    { ttl: "30s" },
  );
  const circleQuery = useZeroQuery(
    () =>
      detailsActive && record?.teamId
        ? queries.circles.byId({ circleId: record.teamId })
        : undefined,
    { ttl: "30s" },
  );
  const adder = $derived(adderQuery.current);
  const circle = $derived(circleQuery.current);
  const addedBy = $derived(
    adder?.user
      ? {
          id: adder.id,
          name: adder.user.name,
          imageUrl: adapter?.imageResolver(adder.user.image),
          imageSrcset: adapter?.imageSrcsetResolver?.(adder.user),
        }
      : null,
  );
  const source = $derived.by(() => {
    if (!(record && adapter)) return;

    const resolved = adapter.sourceOf(record);
    if (resolved.kind !== "circle" || !circle) return resolved;

    return { ...resolved, name: circle.name, emoji: circle.emoji };
  });
</script>

{#if record && source}
  <CustomEmojiHoverShell
    name={record.name}
    accessibleLabel={`:${record.name}:`}
    class={cn("custom-emoji-node", className)}
    onDetailsActiveChange={(active) => (detailsActive = active)}
  >
    {#snippet trigger(triggerProps)}
      <span {...triggerProps} data-type="customEmoji" data-id={id} data-name={name}>
        <CustomEmojiImage
          src={record.src}
          srcset={record.srcset}
          sizes="48px"
          name={record.name}
          muted={record.deletedAt !== null}
        />
      </span>
    {/snippet}
    {#snippet details()}
      <CustomEmojiCard {record} {source} {addedBy} />
    {/snippet}
  </CustomEmojiHoverShell>
{:else}
  <StaticCustomEmoji {id} {name} class={className} />
{/if}
