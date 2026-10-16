<script lang="ts">
  import type { Person } from "@reintersect/tiptap/isomorphic/blockUi";
  import { m } from "@reintersect/copy/messages";
  import BlockUiChip from "#svelte/nodes/blockUi/primitives/BlockUiChip.svelte";
  import { useGlyphOnly } from "#svelte/nodes/blockUi/primitives/glyphOnly.ts";
  import PersonAvatar from "./PersonAvatar.svelte";
  import { useMember } from "./useMember.svelte.ts";

  interface Props {
    attrs: Person;
  }

  const { attrs }: Props = $props();

  const member = useMember(() => attrs.memberId);
  const glyphOnly = useGlyphOnly();

  const memberHref = $derived(member.current?.href);
  const href = $derived(memberHref ?? attrs.href);
  const external = $derived(memberHref === undefined && attrs.href !== undefined);
  const spoken = $derived(
    external ? `${attrs.name} ${m.common_a11y_opens_in_new_tab()}` : attrs.name,
  );
</script>

{#if glyphOnly}
  <span class="inline-flex size-5 items-center justify-center" data-type="uiPerson" data-block-atom>
    <PersonAvatar person={attrs} class="size-5" />
    <span class="sr-only">{attrs.name}</span>
  </span>
{:else}
  <BlockUiChip
    tone="neutral"
    label={attrs.name}
    glyph={{ kind: "none" }}
    {spoken}
    {href}
    {external}
    dataType="uiPerson"
  >
    {#snippet leading()}
      <span class="flex shrink-0" data-chip-avatar>
        <PersonAvatar person={attrs} class="size-4" />
      </span>
    {/snippet}
  </BlockUiChip>
{/if}
