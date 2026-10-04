<script lang="ts">
  import Ellipsis from "@lucide/svelte/icons/ellipsis";

  interface Props {
    label: string;
    onMenu: (anchor: HTMLElement) => void;
  }

  const { label, onMenu }: Props = $props();
</script>

<button
  type="button"
  class="inline-flex size-10 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring group-data-[menu-open]/row:bg-muted group-data-[menu-open]/row:text-foreground @md/people:size-7"
  aria-haspopup="menu"
  aria-label={label}
  onclick={(event) => onMenu(event.currentTarget)}
>
  <Ellipsis class="size-5 @md/people:size-4" aria-hidden="true" />
</button>
