<script lang="ts">
  import type Plus from "@lucide/svelte/icons/plus";
  import type { HTMLButtonAttributes } from "svelte/elements";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";

  interface Props extends Omit<HTMLButtonAttributes, "class" | "type"> {
    icon: typeof Plus;
    label: string;
    opensMenu?: boolean;
  }

  const { icon: Icon, label, opensMenu = false, ...rest }: Props = $props();
</script>

<button
  {...rest}
  type="button"
  class="group w-full items-center justify-start flex gap-3.5 px-4 py-4 transition-colors hover:bg-accent/40 focus-visible:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset disabled:pointer-events-none disabled:opacity-50 sm:px-5"
>
  <Icon
    class="size-4 shrink-0 text-muted-foreground transition-colors group-hover:text-foreground group-focus-visible:text-foreground"
  />
  <span class="block text-sm font-medium">{label}</span>
  {#if opensMenu}
    <ChevronRight
      class="size-4 shrink-0 text-muted-foreground/70 transition-colors group-hover:text-foreground group-focus-visible:text-foreground mr-1 ml-auto"
    />
  {/if}
</button>
