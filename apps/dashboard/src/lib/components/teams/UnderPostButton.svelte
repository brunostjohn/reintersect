<script lang="ts">
  import type { Component } from "svelte";
  import type { HTMLButtonAttributes } from "svelte/elements";
  import { cn } from "@reintersect/ui/utils";

  interface Props extends HTMLButtonAttributes {
    title: string;
    icon: Component;
    iconClass?: string;
  }

  const { title, icon: Icon, iconClass, class: className, ...rest }: Props = $props();
</script>

<button {...rest} type="button" class={cn("group flex items-center gap-2", className)}>
  <Icon class={cn("h-5 w-5", iconClass)} />
  <p class="text-muted-foreground transition-all group-hover:text-primary">{title}</p>
</button>
