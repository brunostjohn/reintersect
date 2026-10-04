<script lang="ts">
  import type { Snippet } from "svelte";
  import type { PersonRowPerson, PersonRowSelection } from "./types";
  import { Checkbox, cn, FacehashAvatar } from "@reintersect/ui";

  interface Props {
    person: PersonRowPerson;
    as?: "li" | "div";
    selection?: PersonRowSelection;
    selectionSlot?: boolean;
    identity: Snippet;
    status: Snippet;
    trailing?: Snippet;
    class?: string;
    statusClass?: string;
  }

  const {
    person,
    as = "li",
    selection,
    selectionSlot = true,
    identity,
    status,
    trailing,
    class: className,
    statusClass,
  }: Props = $props();

  const labelFor = $derived(selection && !selection.disabled ? selection.id : undefined);
</script>

<svelte:element
  this={as}
  class={cn("flex h-12 items-center gap-3 px-3 text-[13px] sm:px-4", className)}
>
  {#if selectionSlot}
    <span class="flex size-4 shrink-0 items-center justify-center">
      {#if selection}
        <Checkbox
          id={selection.id}
          checked={selection.checked}
          disabled={selection.disabled}
          aria-label={selection.label}
          onCheckedChange={selection.onToggle}
        />
      {/if}
    </span>
  {/if}

  <FacehashAvatar
    id={person.id}
    name={person.displayName}
    imageUrl={person.avatarUrl}
    class="size-7 shrink-0 rounded-full"
  />

  <!-- biome-ignore lint/a11y/noLabelWithoutControl: the identity snippet renders the label text -->
  <label
    for={labelFor}
    class={cn("flex min-w-0 flex-1 flex-col leading-4", labelFor && "cursor-pointer")}
  >
    {@render identity()}
  </label>

  <span class={cn("shrink-0 text-right text-muted-foreground", statusClass)}>
    {@render status()}
  </span>

  {@render trailing?.()}
</svelte:element>
