<script lang="ts">
  import type { Person } from "@reintersect/tiptap/isomorphic/blockUi";
  import { m } from "@reintersect/copy/messages";
  import PersonAvatar from "#svelte/nodes/blockUi/data/person/PersonAvatar.svelte";
  import { useMember } from "#svelte/nodes/blockUi/data/person/useMember.svelte.ts";
  import {
    BLOCK_UI_INSET_FOCUS_RING_CLASS,
    BLOCK_UI_TYPE,
  } from "#svelte/nodes/blockUi/primitives/visual.ts";

  interface Props {
    person: Person;
  }

  const { person }: Props = $props();

  const member = useMember(() => person.memberId);

  const memberHref = $derived(member.current?.href);
  const href = $derived(memberHref ?? person.href);
  const external = $derived(memberHref === undefined && person.href !== undefined);
</script>

{#snippet face()}
  <PersonAvatar {person} class="size-6" />
  <span dir="auto" class="min-w-0 break-words">{person.name}</span>
{/snippet}

{#if href === undefined}
  <div class={["flex min-w-0 items-center gap-2 px-2 py-1.5", BLOCK_UI_TYPE.body]}>
    {@render face()}
  </div>
{:else}
  <a
    {href}
    target={external ? "_blank" : undefined}
    rel={external ? "noopener noreferrer" : undefined}
    class={[
      "flex min-w-0 items-center gap-2 rounded-md px-2 py-1.5 text-foreground no-underline transition-colors hover:bg-foreground/[0.06]",
      BLOCK_UI_TYPE.body,
      BLOCK_UI_INSET_FOCUS_RING_CLASS,
    ]}
  >
    {@render face()}
    {#if external}
      <span class="sr-only">{m.common_a11y_opens_in_new_tab()}</span>
    {/if}
  </a>
{/if}
