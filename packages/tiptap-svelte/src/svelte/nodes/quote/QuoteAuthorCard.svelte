<script lang="ts">
  import type { Snippet } from "svelte";
  import type { MentionDataAdapter } from "#svelte/nodes/mention/types.ts";
  import { m } from "@reintersect/copy/messages";
  import * as HoverCard from "@reintersect/ui/components/HoverCard";
  import { mergeProps } from "@reintersect/ui/utils";
  import { useHydratedIsPhone } from "#svelte/hydratedIsPhone.svelte.ts";
  import QuoteAuthorDetails from "./QuoteAuthorDetails.svelte";

  interface Props {
    data: MentionDataAdapter;
    memberId: string;
    name: string;
    children: Snippet;
  }

  const { data, memberId, name, children }: Props = $props();

  const isPhone = useHydratedIsPhone();

  let open = $state(false);
</script>

{#if isPhone.current}
  {@render children()}
{:else}
  <HoverCard.Root bind:open openDelay={750} closeDelay={120}>
    <HoverCard.Trigger>
      {#snippet child({ props })}
        {@const {
          role: _role,
          "aria-haspopup": _ariaHaspopup,
          "aria-expanded": _ariaExpanded,
          "aria-controls": _ariaControls,
          ...triggerProps
        } = props}
        <span
          {...mergeProps(triggerProps, { onclick: () => (open = false) })}
          class="flex min-w-0 items-center gap-1.5"
          data-quote-author-card={memberId}
        >
          {@render children()}
        </span>
      {/snippet}
    </HoverCard.Trigger>
    <HoverCard.Content
      class="w-[296px] max-w-[calc(100vw-2rem)] rounded-xl border-card-foreground/15 bg-primary-foreground bg-opacity-100 p-0 text-primary shadow-lg backdrop-blur-lg backdrop-saturate-150 dark:backdrop-brightness-75"
      align="start"
      sideOffset={6}
      role="dialog"
      aria-label={m.member_card_label({ name })}
    >
      <QuoteAuthorDetails {data} {memberId} {name} />
    </HoverCard.Content>
  </HoverCard.Root>
{/if}
