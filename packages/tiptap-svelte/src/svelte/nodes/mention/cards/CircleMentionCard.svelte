<script lang="ts">
  import Globe2 from "@lucide/svelte/icons/globe-2";
  import Link2 from "@lucide/svelte/icons/link-2";
  import LockKeyhole from "@lucide/svelte/icons/lock-keyhole";

  interface Props {
    name: string;
    emoji?: string | null;
    visibility: "public" | "private" | "connect";
    onActivate: () => void;
  }

  const { name, emoji, visibility, onActivate }: Props = $props();
</script>

<div class="space-y-3">
  <div class="flex items-center gap-3">
    <div class="bg-muted flex size-9 shrink-0 items-center justify-center rounded-md text-lg">
      {emoji ?? "#"}
    </div>
    <div class="min-w-0">
      <p class="truncate text-sm font-semibold">{name}</p>
      <p class="text-muted-foreground flex items-center gap-1 text-xs">
        {#if visibility === "public"}
          <Globe2 class="size-3" />
          Public circle
        {:else if visibility === "connect"}
          <Link2 class="size-3" />
          Connect circle
        {:else if visibility === "private"}
          <LockKeyhole class="size-3" />
          Private circle
        {/if}
      </p>
    </div>
  </div>
  <button
    type="button"
    onclick={onActivate}
    class="flex h-8 w-full items-center justify-center rounded-md bg-brand-600 text-xs font-medium text-white transition-colors hover:bg-brand-700"
  >
    Open circle
  </button>
</div>
