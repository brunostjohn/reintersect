<script lang="ts">
  import { CustomEmojiImage } from "@reintersect/ui/customEmojiImage";
  import { cn } from "@reintersect/ui/utils";
  import { useCustomEmojiDataAdapter, useOptionalCustomEmojiAdapter } from "./adapter.ts";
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
  const data = useCustomEmojiDataAdapter();
  const record = $derived(id ? adapter?.byId(id) : undefined);

  let detailsActive = $state(false);
  const adderQuery = data?.useAdder(() =>
    detailsActive && record?.addedByMemberId ? { memberId: record.addedByMemberId } : undefined,
  );
  const circleQuery = data?.useCircle(() =>
    detailsActive && record?.teamId ? { circleId: record.teamId } : undefined,
  );
  const adder = $derived(adderQuery?.current);
  const circle = $derived(circleQuery?.current);
  const addedBy = $derived(adder?.user ? { id: adder.id, ...adder.user } : null);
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
