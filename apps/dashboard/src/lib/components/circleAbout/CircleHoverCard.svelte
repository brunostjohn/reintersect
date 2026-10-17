<script lang="ts">
  import type { Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";
  import type { CircleChatView } from "$lib/components/circleChat/shell/types";
  import { circleViewPath } from "@reintersect/effect/schema";
  import { cn } from "@reintersect/ui/utils";
  import CircleHoverCardHost from "./CircleHoverCardHost.svelte";
  import { CircleHover } from "./circleHover.svelte";

  interface Props extends Omit<HTMLAttributes<HTMLElement>, "children"> {
    slug: string;
    teamId?: string;
    view?: CircleChatView;
    link?: boolean;
    live?: boolean;
    children: Snippet;
  }

  const {
    slug,
    teamId,
    view = "chat",
    link = true,
    live = true,
    class: className,
    children,
    ...rest
  }: Props = $props();

  const circleHover = new CircleHover();
</script>

{#if link}
  <a
    {...rest}
    href={circleViewPath({ teamSlug: slug, view })}
    class={cn("rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring", className)}
    data-circle-hover-card={slug}
    {@attach circleHover.attach}
  >
    {@render children()}
  </a>
{:else}
  <span {...rest} class={className} data-circle-hover-card={slug} {@attach circleHover.attach}>
    {@render children()}
  </span>
{/if}

<CircleHoverCardHost {slug} {circleHover} {live} {link} {teamId} {view} />
