<script lang="ts">
  import type { Snippet } from "svelte";
  import type { PersonCardContext } from "./types";
  import { cn } from "@reintersect/ui/utils";
  import { MEMBER_NAME_LINK_CLASS } from "$lib/components/identity/MemberHoverCard.svelte";
  import PersonCardSurface from "./PersonCardSurface.svelte";

  interface Props {
    personId: string;
    name: string;
    context?: PersonCardContext;
    class?: string;
    children: Snippet;
  }

  const { personId, name, context, class: className, children }: Props = $props();

  let open = $state(false);
</script>

<PersonCardSurface {personId} {name} {context} bind:open>
  {#snippet trigger(triggerProps)}
    {@const {
      role: _role,
      "aria-haspopup": _ariaHaspopup,
      "aria-expanded": _ariaExpanded,
      type: _type,
      href: _href,
      ...rest
    } = triggerProps}
    <button
      {...rest}
      type="button"
      class={cn(
        "inline min-w-0 rounded-sm text-left [-webkit-touch-callout:none]",
        MEMBER_NAME_LINK_CLASS,
        className,
      )}
      aria-haspopup="dialog"
      aria-expanded={open}
      data-person-card-trigger={personId}
    >
      {@render children()}
    </button>
  {/snippet}
</PersonCardSurface>
