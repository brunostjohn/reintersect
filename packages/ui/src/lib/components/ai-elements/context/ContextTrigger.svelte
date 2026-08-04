<script lang="ts">
  import { Button, type ButtonProps } from "#lib/components/ui/button/index.js";
  import { HoverCardTrigger } from "#lib/components/ui/hover-card/index.js";
  import ContextIcon from "#lib/components/ai-elements/context/ContextIcon.svelte";
  import { getContextValue } from "#lib/components/ai-elements/context/context-context.svelte.js";

  interface Props extends ButtonProps {
    children?: import("svelte").Snippet;
    [key: string]: any;
  }

  let { children, variant = "ghost", ...props }: Props = $props();

  const context = getContextValue();
</script>

<HoverCardTrigger>
  {#if children}
    {@render children()}
  {:else}
    <Button type="button" {variant} {...props}>
      <span class="text-muted-foreground font-medium"> {context.displayPercent} </span>
      <ContextIcon />
    </Button>
  {/if}
</HoverCardTrigger>
